import type { SupportedLang } from '../../../i18n/types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bold,
  Check,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Italic,
  List,
  ListOrdered,
  Minus,
  MoreHorizontal,
  Paperclip,
  Pin,
  Printer,
  RotateCcw,
  Search,
  Share,
  Sparkles,
  SquarePen,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import type { NoteAttachment, NoteItem } from '../../../types';
import { useT } from '../../../i18n';
import { useAppStore } from '../../../store/useAppStore';
import { hasUsableAiConfig } from '../../../platform/ai';
import { markdownToNoteHtml, extractNoteTitleAndPreview } from '../../../engine/noteMarkdown';
import { loadImageFromDB, saveImageToDB } from '../../../platform/storage';
import { NotesAiPanel } from './NotesAiPanel';
import {
  buildNoteExtractPrompt,
  runNoteAiStream,
  type NoteAiPresetAction,
} from './noteAiService';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../../hooks/motion/useGenieWindowManager';
import {
  downloadTextFile,
  exportNoteAsImage,
  extractAttachmentIdsFromElement,
  formatAttachmentSize,
  formatLongDateTime,
  getNoteEditableHtml,
  getNoteTime,
  getSafeNoteFilename,
  htmlToPlainText,
  noteToMarkdown,
  noteToStandaloneHtml,
  printNoteClean,
  sanitizeNoteHtml,
  type NoteFilterTag,
} from './notesUtils';

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const EDITOR_COMMIT_DEBOUNCE_MS = 250;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsDataURL(file);
  });
}

interface NotesEditorPaneProps {
  systemDark: boolean;
  lang: SupportedLang;
  activeNote: NoteItem | null;
  isTrashView: boolean;
  searchQuery: string;
  filterTag: NoteFilterTag | null;
  copied: boolean;
  hasSearchOrFilter: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  editorScrollRef?: React.RefObject<HTMLDivElement | null>;
  commitEditorRef?: React.MutableRefObject<((force?: boolean) => void) | null>;
  checklistSignal?: number;
  aiToggleSignal?: number;
  onFocusEditor: () => void;
  onNewNote: () => void;
  onTogglePinNote: (id: string) => void;
  onCopyNote: () => void;
  onDeleteNote: () => void;
  onRestoreNote: (id: string) => void;
  onSearchChange: (val: string) => void;
  onFilterTagChange: (tag: NoteFilterTag | null) => void;
  onEditNoteContent: (
    id: string,
    text: string,
    bodyHtml: string,
    attachments?: NoteAttachment[]
  ) => void;
  onOpenAiSettings?: () => void;
  onSendToAiAssistant?: (prompt: string) => void;
}

function findAncestor(node: Node | null, predicate: (el: HTMLElement) => boolean): HTMLElement | null {
  let cur: Node | null = node;
  while (cur) {
    if (cur.nodeType === Node.ELEMENT_NODE && predicate(cur as HTMLElement)) {
      return cur as HTMLElement;
    }
    cur = cur.parentNode;
  }
  return null;
}

function buildChecklistRowElement(checked: boolean, text = ''): HTMLDivElement {
  const row = document.createElement('div');
  row.setAttribute('data-checklist-item', 'true');
  row.setAttribute('data-checked', checked ? 'true' : 'false');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('data-checklist-toggle', 'true');
  btn.setAttribute('contenteditable', 'false');
  btn.setAttribute('role', 'checkbox');
  btn.setAttribute('aria-checked', checked ? 'true' : 'false');

  const span = document.createElement('span');
  span.setAttribute('data-checklist-text', 'true');
  if (text) {
    span.textContent = text;
  } else {
    span.appendChild(document.createElement('br'));
  }

  row.appendChild(btn);
  row.appendChild(span);
  return row;
}

function buildInlineAttachmentNode(att: NoteAttachment, url?: string): HTMLSpanElement {
  const isImg = att.mimeType.startsWith('image/');
  const wrap = document.createElement('span');
  wrap.setAttribute('data-inline-att', 'true');
  wrap.setAttribute('data-att-id', att.id);
  wrap.setAttribute('data-att-kind', isImg ? 'image' : 'file');
  wrap.setAttribute('data-att-view', att.viewSize === 'small' ? 'small' : 'large');
  wrap.setAttribute('data-att-name', att.name);
  wrap.setAttribute('data-att-size', String(att.size));
  wrap.setAttribute('contenteditable', 'false');
  wrap.setAttribute('draggable', 'false');

  if (isImg) {
    const img = document.createElement('img');
    img.setAttribute('alt', att.name);
    img.setAttribute('draggable', 'false');
    if (url) img.src = url;
    wrap.appendChild(img);
  } else {
    const nameSpan = document.createElement('span');
    nameSpan.textContent = `${att.name} (${formatAttachmentSize(att.size)})`;
    wrap.appendChild(nameSpan);
  }
  return wrap;
}

function createEmptyParagraph(): HTMLDivElement {
  const div = document.createElement('div');
  div.appendChild(document.createElement('br'));
  return div;
}

function normalizeAttachmentNodesInEditor(el: HTMLElement): void {
  const nodes = Array.from(el.querySelectorAll<HTMLElement>('[data-inline-att="true"]'));
  for (const rawNode of nodes) {
    let attNode: HTMLElement = rawNode;
    if (attNode.tagName.toUpperCase() !== 'SPAN') {
      const span = document.createElement('span');
      for (const attr of Array.from(attNode.attributes)) {
        span.setAttribute(attr.name, attr.value);
      }
      while (attNode.firstChild) {
        span.appendChild(attNode.firstChild);
      }
      attNode.replaceWith(span);
      attNode = span;
    }

    if (attNode.parentElement === el) {
      const wrapper = document.createElement('div');
      attNode.replaceWith(wrapper);
      wrapper.appendChild(attNode);
    }

    const parent = attNode.parentNode;
    if (!parent) continue;
    if (!attNode.previousSibling || attNode.previousSibling.nodeType !== Node.TEXT_NODE) {
      parent.insertBefore(document.createTextNode('\u200B'), attNode);
    }
    if (!attNode.nextSibling || attNode.nextSibling.nodeType !== Node.TEXT_NODE) {
      parent.insertBefore(document.createTextNode('\u200B'), attNode.nextSibling);
    }
  }
}

function placeCaretAdjacentToAttachment(
  el: HTMLElement,
  attEl: HTMLElement,
  side: 'left' | 'right'
): void {
  const parent = attEl.parentNode;
  if (!parent) return;
  let targetText: Text;
  let offset: number;

  if (side === 'left') {
    if (attEl.previousSibling && attEl.previousSibling.nodeType === Node.TEXT_NODE) {
      targetText = attEl.previousSibling as Text;
    } else {
      targetText = document.createTextNode('\u200B');
      parent.insertBefore(targetText, attEl);
    }
    offset = targetText.length;
  } else {
    if (attEl.nextSibling && attEl.nextSibling.nodeType === Node.TEXT_NODE) {
      targetText = attEl.nextSibling as Text;
    } else {
      targetText = document.createTextNode('\u200B');
      parent.insertBefore(targetText, attEl.nextSibling);
    }
    offset = targetText.data === '\u200B' ? 1 : 0;
  }

  el.focus();
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.setStart(targetText, offset);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

function areAttachmentsEqual(a: NoteAttachment[], b: NoteAttachment[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].id !== b[i].id ||
      a[i].viewSize !== b[i].viewSize ||
      a[i].name !== b[i].name
    ) {
      return false;
    }
  }
  return true;
}

function ChecklistToolbarIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <circle cx="5.2" cy="6.2" r="2.7" fill="currentColor" />
      <path
        d="M4 6.25l.85.85 1.65-1.75"
        stroke="var(--notes-check-stroke, #fff)"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.6 6.2h7" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <circle cx="5.2" cy="13.8" r="2.2" stroke="currentColor" strokeWidth="1.3" />
      <path d="M9.6 13.8h7" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export const NotesEditorPane: React.FC<NotesEditorPaneProps> = ({
  systemDark,
  lang,
  activeNote,
  isTrashView,
  searchQuery,
  filterTag,
  copied,
  hasSearchOrFilter,
  searchInputRef,
  editorScrollRef,
  commitEditorRef,
  checklistSignal = 0,
  aiToggleSignal = 0,
  onFocusEditor,
  onNewNote,
  onTogglePinNote,
  onCopyNote,
  onDeleteNote,
  onRestoreNote,
  onSearchChange,
  onFilterTagChange,
  onEditNoteContent,
  onOpenAiSettings,
  onSendToAiAssistant,
}) => {
  const t = useT();
  const aiSettings = useAppStore((s) => s.settings.ai);
  const aiReady = hasUsableAiConfig(aiSettings);
  const [formatOpen, setFormatOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeTableCell, setActiveTableCell] = useState<HTMLTableCellElement | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [attachmentNotice, setAttachmentNotice] = useState('');
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});
  const [previewImage, setPreviewImage] = useState<{ name: string; url: string } | null>(null);
  const [attCtx, setAttCtx] = useState<{ att: NoteAttachment; x: number; y: number } | null>(null);
  const [editorCtx, setEditorCtx] = useState<{
    x: number;
    y: number;
    inTable: boolean;
  } | null>(null);
  const [editorSubmenu, setEditorSubmenu] = useState<'style' | 'font' | 'transform' | 'ai' | null>(null);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResultText, setAiResultText] = useState('');
  const [aiErrorText, setAiErrorText] = useState('');
  const [aiLastAction, setAiLastAction] = useState<NoteAiPresetAction | null>(null);
  const [aiLastCustomPrompt, setAiLastCustomPrompt] = useState('');
  const [aiSelectionText, setAiSelectionText] = useState('');

  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const formatRef = useRef<HTMLDivElement | null>(null);
  const shareRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const editorCtxRef = useRef<HTMLDivElement | null>(null);
  const attCtxRef = useRef<HTMLDivElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const internalDragRef = useRef(false);
  const loadedNoteRef = useRef<NoteItem | null>(null);
  const isTrashViewRef = useRef(isTrashView);
  const onEditNoteContentRef = useRef(onEditNoteContent);
  const dirtyRef = useRef(false);
  const isComposingRef = useRef(false);
  const commitTimerRef = useRef<number | null>(null);
  const lastCommittedNoteIdRef = useRef<string | null>(null);
  const lastCommittedHtmlRef = useRef<string | null>(null);
  const attachmentMetaCacheRef = useRef<Map<string, NoteAttachment>>(new Map());
  const lastChecklistSignalRef = useRef(checklistSignal);
  const lastAiToggleSignalRef = useRef(aiToggleSignal);
  const aiAbortRef = useRef<AbortController | null>(null);
  const savedAiRangeRef = useRef<Range | null>(null);

  isTrashViewRef.current = isTrashView;
  onEditNoteContentRef.current = onEditNoteContent;

  const commitEditorNow = useCallback((force = false) => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    const el = editorRef.current;
    const targetNote = loadedNoteRef.current;
    if (!el || !targetNote || isTrashViewRef.current) {
      dirtyRef.current = false;
      return;
    }
    if (!force && !dirtyRef.current) return;

    const cleanHtml = sanitizeNoteHtml(el.innerHTML);
    const plain = htmlToPlainText(cleanHtml);
    const domAttIds = extractAttachmentIdsFromElement(el);

    const metaCache = attachmentMetaCacheRef.current;
    const syncedAttachments: NoteAttachment[] = [];
    for (const attId of domAttIds) {
      const cached = metaCache.get(attId);
      if (cached) {
        const node = el.querySelector<HTMLElement>(`[data-inline-att="true"][data-att-id="${attId}"]`);
        const domView = node?.getAttribute('data-att-view') === 'small' ? 'small' : 'large';
        if (cached.viewSize !== domView) {
          const updated: NoteAttachment = { ...cached, viewSize: domView };
          metaCache.set(attId, updated);
          syncedAttachments.push(updated);
        } else {
          syncedAttachments.push(cached);
        }
      }
    }

    const prevAttachments = targetNote.attachments ?? [];
    const attachmentsChanged = !areAttachmentsEqual(prevAttachments, syncedAttachments);

    dirtyRef.current = false;
    lastCommittedNoteIdRef.current = targetNote.id;
    lastCommittedHtmlRef.current = cleanHtml;
    loadedNoteRef.current = {
      ...targetNote,
      text: plain,
      bodyHtml: cleanHtml,
      attachments: syncedAttachments,
    };

    onEditNoteContentRef.current(
      targetNote.id,
      plain,
      cleanHtml,
      attachmentsChanged ? syncedAttachments : undefined
    );
  }, []);

  useEffect(() => {
    if (!commitEditorRef) return;
    commitEditorRef.current = commitEditorNow;
    return () => {
      if (commitEditorRef.current === commitEditorNow) {
        commitEditorRef.current = null;
      }
    };
  }, [commitEditorRef, commitEditorNow]);

  useEffect(() => {
    const onDismissTransients = () => {
      setFormatOpen(false);
      setShareOpen(false);
      setMoreMenuOpen(false);
      setEditorCtx(null);
      setEditorSubmenu(null);
      setAttCtx(null);
      setPreviewImage(null);
    };
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
  }, []);

  const scheduleEditorCommit = useCallback(() => {
    if (!loadedNoteRef.current || isTrashViewRef.current) return;
    dirtyRef.current = true;
    if (isComposingRef.current) return;
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
    }
    commitTimerRef.current = window.setTimeout(() => {
      commitTimerRef.current = null;
      commitEditorNow(false);
    }, EDITOR_COMMIT_DEBOUNCE_MS);
  }, [commitEditorNow]);

  const emitEditorChange = useCallback(() => {
    if (!loadedNoteRef.current || isTrashViewRef.current) return;
    dirtyRef.current = true;
    commitEditorNow(true);
  }, [commitEditorNow]);

  const stopAiStream = useCallback(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiBusy(false);
  }, []);

  const captureAiSelection = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (el && sel && sel.rangeCount > 0 && !sel.isCollapsed && el.contains(sel.anchorNode)) {
      const text = sel.toString().trim();
      if (text) {
        savedAiRangeRef.current = sel.getRangeAt(0).cloneRange();
        setAiSelectionText(text);
        return text;
      }
    }
    savedAiRangeRef.current = null;
    setAiSelectionText('');
    return '';
  }, []);

  const openAiPanel = useCallback(
    (forceOpen?: boolean) => {
      if (!activeNote || isTrashView) return;
      commitEditorNow(false);
      setAiPanelOpen((prev) => {
        const next = forceOpen !== undefined ? forceOpen : !prev;
        if (next) {
          captureAiSelection();
          setAiErrorText('');
        } else {
          stopAiStream();
        }
        return next;
      });
    },
    [activeNote, isTrashView, commitEditorNow, captureAiSelection, stopAiStream]
  );

  const runAiTask = useCallback(
    async (action: NoteAiPresetAction, customPrompt = '', overrideSelection?: string) => {
      if (!activeNote || isTrashView) return;
      if (!aiReady) {
        setAiErrorText(t.notepadAiMissingConfig);
        return;
      }
      commitEditorNow(false);
      const selected = overrideSelection !== undefined ? overrideSelection : aiSelectionText;
      const sourceText = selected || (loadedNoteRef.current?.text ?? activeNote.text);
      if (!sourceText.trim() && action !== 'custom' && action !== 'continue') {
        setAiErrorText(t.notepadAiEmptyWarning);
        return;
      }

      stopAiStream();
      const controller = new AbortController();
      aiAbortRef.current = controller;
      setAiPanelOpen(true);
      setAiBusy(true);
      setAiResultText('');
      setAiErrorText('');
      setAiLastAction(action);
      setAiLastCustomPrompt(customPrompt);

      const res = await runNoteAiStream({
        ai: aiSettings,
        action,
        sourceText,
        customPrompt,
        lang,
        signal: controller.signal,
        onDelta: (_delta, full) => {
          if (aiAbortRef.current === controller) {
            setAiResultText(full);
          }
        },
      });

      if (aiAbortRef.current !== controller) return;
      aiAbortRef.current = null;
      setAiBusy(false);

      if (!res.ok) {
        if (res.error !== 'aborted') {
          setAiErrorText(res.detail || t.translateErrorApi);
        }
        return;
      }
      setAiResultText(res.text);
    },
    [
      activeNote,
      isTrashView,
      aiReady,
      aiSelectionText,
      aiSettings,
      lang,
      commitEditorNow,
      stopAiStream,
      t.notepadAiMissingConfig,
      t.notepadAiEmptyWarning,
      t.translateErrorApi,
    ]
  );

  const handleAiApply = useCallback(
    (mode: 'replace' | 'insert') => {
      const el = editorRef.current;
      const text = aiResultText.trim();
      if (!el || !activeNote || isTrashView || !text) return;

      if (aiLastAction === 'title') {
        const cleanTitle = text.split('\n')[0].replace(/^#+\s*/, '').trim();
        const headingHtml = `<h1>${cleanTitle.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</h1>`;
        const firstEl = el.firstElementChild as HTMLElement | null;
        if (mode === 'replace' && firstEl && firstEl.tagName === 'H1') {
          firstEl.textContent = cleanTitle;
        } else {
          el.insertAdjacentHTML('afterbegin', headingHtml);
        }
        emitEditorChange();
        setAiResultText('');
        setAiSelectionText('');
        savedAiRangeRef.current = null;
        return;
      }

      const generatedHtml = markdownToNoteHtml(text);
      const savedRange = savedAiRangeRef.current;
      if (mode === 'replace' && savedRange && el.contains(savedRange.commonAncestorContainer)) {
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(savedRange);
          savedRange.deleteContents();
          const tpl = document.createElement('template');
          tpl.innerHTML = generatedHtml;
          savedRange.insertNode(tpl.content);
          emitEditorChange();
          setAiResultText('');
          setAiSelectionText('');
          savedAiRangeRef.current = null;
          return;
        }
      }

      if (mode === 'replace' && !aiSelectionText) {
        const preservedAtts = Array.from(
          el.querySelectorAll<HTMLElement>('[data-inline-att="true"]')
        ).map((node) => node.outerHTML);
        el.innerHTML =
          preservedAtts.length > 0
            ? `${generatedHtml}${preservedAtts.map((h) => `<div>\u200B${h}\u200B</div>`).join('')}`
            : generatedHtml;
        emitEditorChange();
        setAiResultText('');
        setAiSelectionText('');
        savedAiRangeRef.current = null;
        return;
      }

      const spacer = document.createElement('div');
      spacer.appendChild(document.createElement('br'));
      el.appendChild(spacer);
      const tpl = document.createElement('template');
      tpl.innerHTML = generatedHtml;
      el.appendChild(tpl.content);
      emitEditorChange();
      setAiResultText('');
      setAiSelectionText('');
      savedAiRangeRef.current = null;
    },
    [aiResultText, aiLastAction, aiSelectionText, activeNote, isTrashView, emitEditorChange]
  );

  const handleExtractActionsToAssistant = useCallback(() => {
    if (!activeNote || !onSendToAiAssistant) return;
    commitEditorNow(false);
    const current = loadedNoteRef.current ?? activeNote;
    const { title } = extractNoteTitleAndPreview(current);
    const prompt = buildNoteExtractPrompt(title, current.text, lang);
    setAiPanelOpen(false);
    onSendToAiAssistant(prompt);
  }, [activeNote, onSendToAiAssistant, commitEditorNow, lang]);

  useEffect(() => {
    if (aiToggleSignal !== lastAiToggleSignalRef.current) {
      lastAiToggleSignalRef.current = aiToggleSignal;
      openAiPanel();
    }
  });

  useEffect(() => {
    stopAiStream();
    setAiResultText('');
    setAiErrorText('');
    setAiSelectionText('');
    savedAiRangeRef.current = null;
  }, [activeNote?.id, stopAiStream]);

  useEffect(() => {
    if (!activeNote?.attachments?.length) return;
    for (const att of activeNote.attachments) {
      attachmentMetaCacheRef.current.set(att.id, att);
    }
  }, [activeNote?.id, activeNote?.attachments]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;

    const prevLoaded = loadedNoteRef.current;
    if (prevLoaded && (!activeNote || prevLoaded.id !== activeNote.id)) {
      commitEditorNow(false);
    }

    if (!activeNote) {
      el.replaceChildren();
      loadedNoteRef.current = null;
      lastCommittedNoteIdRef.current = null;
      lastCommittedHtmlRef.current = null;
      dirtyRef.current = false;
      setActiveTableCell(null);
      return;
    }

    const isNoteSwitch = !prevLoaded || prevLoaded.id !== activeNote.id;
    const editableHtml = getNoteEditableHtml(activeNote);
    const isExternalBodyUpdate =
      !isNoteSwitch &&
      !dirtyRef.current &&
      !isComposingRef.current &&
      (lastCommittedNoteIdRef.current !== activeNote.id ||
        lastCommittedHtmlRef.current !== editableHtml);

    if (isNoteSwitch || isExternalBodyUpdate) {
      el.innerHTML = editableHtml;
      normalizeAttachmentNodesInEditor(el);
      loadedNoteRef.current = activeNote;
      lastCommittedNoteIdRef.current = activeNote.id;
      lastCommittedHtmlRef.current = editableHtml;
      dirtyRef.current = false;
      setActiveTableCell(null);

      // 首次加载旧数据时一次性将未入正文的遗留附件迁移入正文行
      if (isNoteSwitch && !isTrashView && (activeNote.attachments?.length ?? 0) > 0) {
        let migrated = false;
        for (const att of activeNote.attachments ?? []) {
          attachmentMetaCacheRef.current.set(att.id, att);
          if (!el.querySelector(`[data-inline-att="true"][data-att-id="${att.id}"]`)) {
            const line = document.createElement('div');
            line.appendChild(document.createTextNode('\u200B'));
            line.appendChild(buildInlineAttachmentNode(att));
            line.appendChild(document.createTextNode('\u200B'));
            el.appendChild(line);
            migrated = true;
          }
        }
        if (migrated) {
          el.appendChild(createEmptyParagraph());
          dirtyRef.current = true;
          commitEditorNow(true);
        }
      }
    } else {
      loadedNoteRef.current = activeNote;
    }
  }, [activeNote?.id, activeNote?.bodyHtml, activeNote?.text, isTrashView, commitEditorNow]);

  useEffect(() => {
    const handlePageHide = () => {
      commitEditorNow(false);
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      commitEditorNow(false);
    };
  }, [commitEditorNow]);

  useEffect(() => {
    if (!formatOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (formatRef.current && !formatRef.current.contains(e.target as Node)) {
        setFormatOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [formatOpen]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [moreMenuOpen]);

  useEffect(() => {
    if (!shareOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (shareRef.current && !shareRef.current.contains(e.target as Node)) {
        setShareOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [shareOpen]);

  useEffect(() => {
    if (!searchFocused) return;
    const onDocDown = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [searchFocused]);

  useEffect(() => {
    if (!editorCtx) return;
    const onDocDown = (e: MouseEvent) => {
      if (editorCtxRef.current && !editorCtxRef.current.contains(e.target as Node)) {
        setEditorCtx(null);
        setEditorSubmenu(null);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [editorCtx]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.querySelectorAll('[data-active-cell="true"]').forEach((node) => {
      node.removeAttribute('data-active-cell');
    });
    if (activeTableCell && el.contains(activeTableCell)) {
      activeTableCell.setAttribute('data-active-cell', 'true');
    }
  }, [activeTableCell]);

  const updateTableContext = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      setActiveTableCell(null);
      return;
    }
    const cell = findAncestor(
      sel.anchorNode,
      (node) => node.tagName === 'TD' || node.tagName === 'TH'
    ) as HTMLTableCellElement | null;
    setActiveTableCell(cell && el.contains(cell) ? cell : null);
  }, []);

  const ensureFocusAtEnd = () => {
    const el = editorRef.current;
    if (!el) return;
    let last = el.lastElementChild as HTMLElement | null;
    if (!last || last.getAttribute('data-inline-att') === 'true' || last.tagName === 'TABLE' || last.tagName === 'UL' || last.tagName === 'OL') {
      const nextDiv = document.createElement('div');
      nextDiv.appendChild(document.createElement('br'));
      el.appendChild(nextDiv);
      last = nextDiv;
      emitEditorChange();
    }
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(last);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const ensureFocusInsideEditor = () => {
    const el = editorRef.current;
    if (!el) return null;
    el.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    return window.getSelection();
  };

  const applyFormatBlock = (tag: 'h1' | 'h2' | 'h3' | 'div' | 'pre') => {
    if (!activeNote || isTrashView) return;
    ensureFocusInsideEditor();
    document.execCommand('formatBlock', false, `<${tag}>`);
    emitEditorChange();
    setFormatOpen(false);
  };

  const applyInlineCommand = (cmd: 'bold' | 'italic' | 'underline' | 'strikeThrough') => {
    if (!activeNote || isTrashView) return;
    ensureFocusInsideEditor();
    document.execCommand(cmd, false);
    emitEditorChange();
  };

  const applyList = (type: 'bullet' | 'dashed' | 'ordered') => {
    if (!activeNote || isTrashView) return;
    const sel = ensureFocusInsideEditor();
    document.execCommand(type === 'ordered' ? 'insertOrderedList' : 'insertUnorderedList', false);
    if (sel && sel.rangeCount > 0) {
      const ul = findAncestor(sel.anchorNode, (n) => n.tagName === 'UL');
      if (ul) {
        if (type === 'dashed') ul.setAttribute('data-list-style', 'dashed');
        else ul.removeAttribute('data-list-style');
      }
    }
    emitEditorChange();
    setFormatOpen(false);
  };

  const handleInsertChecklist = () => {
    if (!activeNote || isTrashView) return;
    const el = editorRef.current;
    const sel = ensureFocusInsideEditor();
    if (!el || !sel || sel.rangeCount === 0) return;

    const existingRow = findAncestor(
      sel.anchorNode,
      (n) => n.getAttribute('data-checklist-item') === 'true'
    );
    if (existingRow) {
      const textEl = existingRow.querySelector('[data-checklist-text="true"]');
      const plain = document.createElement('div');
      if (textEl && textEl.textContent) {
        plain.textContent = textEl.textContent;
      } else {
        plain.appendChild(document.createElement('br'));
      }
      existingRow.replaceWith(plain);
      const r = document.createRange();
      r.selectNodeContents(plain);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
      emitEditorChange();
      return;
    }

    const block = findAncestor(
      sel.anchorNode,
      (n) => n.parentElement === el && n.tagName !== 'TABLE'
    );
    const initialText = block ? block.textContent ?? '' : '';
    const row = buildChecklistRowElement(false, initialText);
    if (block && block !== el) {
      block.replaceWith(row);
    } else {
      el.appendChild(row);
    }
    const textSpan = row.querySelector('[data-checklist-text="true"]');
    if (textSpan) {
      const r = document.createRange();
      r.selectNodeContents(textSpan);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    emitEditorChange();
  };

  useEffect(() => {
    if (checklistSignal !== lastChecklistSignalRef.current) {
      lastChecklistSignalRef.current = checklistSignal;
      handleInsertChecklist();
    }
  });

  const handleTextTransform = (mode: 'upper' | 'lower' | 'capitalize') => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const raw = sel.toString();
    let next = raw;
    if (mode === 'upper') next = raw.toUpperCase();
    else if (mode === 'lower') next = raw.toLowerCase();
    else next = raw.replace(/\b\w/g, (ch) => ch.toUpperCase());
    document.execCommand('insertText', false, next);
    emitEditorChange();
  };

  const handleClipboardCmd = async (cmd: 'cut' | 'copy' | 'paste') => {
    if (cmd === 'paste') {
      try {
        const text = await navigator.clipboard.readText();
        ensureFocusInsideEditor();
        if (text) document.execCommand('insertText', false, text);
        emitEditorChange();
      } catch {
        // 浏览器拒绝剪贴板读取时静默跳过
      }
      return;
    }
    document.execCommand(cmd, false);
    if (cmd === 'cut') emitEditorChange();
  };

  const handleInsertTable = () => {
    if (!activeNote || isTrashView) return;
    const el = editorRef.current;
    const sel = ensureFocusInsideEditor();
    if (!el || !sel || sel.rangeCount === 0) return;

    const table = document.createElement('table');
    table.setAttribute('data-note-table', 'true');
    const tbody = document.createElement('tbody');
    for (let r = 0; r < 2; r += 1) {
      const tr = document.createElement('tr');
      for (let c = 0; c < 2; c += 1) {
        const td = document.createElement('td');
        td.appendChild(document.createElement('br'));
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    const anchorBlock = findAncestor(sel.anchorNode, (n) => n.parentElement === el);
    const afterDiv = document.createElement('div');
    afterDiv.appendChild(document.createElement('br'));
    if (anchorBlock) {
      anchorBlock.after(table, afterDiv);
    } else {
      el.append(table, afterDiv);
    }

    const firstCell = table.querySelector('td');
    if (firstCell) {
      const r = document.createRange();
      r.selectNodeContents(firstCell);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      setActiveTableCell(firstCell);
    }
    emitEditorChange();
  };

  const handleTableAction = (action: 'addRow' | 'addCol' | 'delRow' | 'delCol' | 'delTable') => {
    if (!activeTableCell || isTrashView) return;
    const tr = activeTableCell.parentElement as HTMLTableRowElement | null;
    const table = findAncestor(activeTableCell, (n) => n.tagName === 'TABLE') as HTMLTableElement | null;
    if (!tr || !table) return;

    const rowIdx = tr.rowIndex;
    const colIdx = activeTableCell.cellIndex;
    const colCount = tr.cells.length;

    if (action === 'delTable') {
      table.remove();
      setActiveTableCell(null);
    } else if (action === 'addRow') {
      const newRow = table.insertRow(rowIdx + 1);
      for (let c = 0; c < colCount; c += 1) {
        const td = newRow.insertCell(c);
        td.appendChild(document.createElement('br'));
      }
    } else if (action === 'addCol') {
      Array.from(table.rows).forEach((row) => {
        const td = row.insertCell(colIdx + 1);
        td.appendChild(document.createElement('br'));
      });
    } else if (action === 'delRow') {
      if (table.rows.length <= 1) {
        table.remove();
        setActiveTableCell(null);
      } else {
        table.deleteRow(rowIdx);
        setActiveTableCell(null);
      }
    } else if (action === 'delCol') {
      if (colCount <= 1) {
        table.remove();
        setActiveTableCell(null);
      } else {
        Array.from(table.rows).forEach((row) => {
          if (row.cells[colIdx]) row.deleteCell(colIdx);
        });
        setActiveTableCell(null);
      }
    }
    emitEditorChange();
  };

  const handleEditorMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isTrashView || e.button !== 0) return;
    const el = editorRef.current;
    if (!el) return;
    const target = e.target as HTMLElement;
    const inlineAtt = target.closest('[data-inline-att="true"]') as HTMLElement | null;
    if (inlineAtt && el.contains(inlineAtt)) {
      if (inlineAtt.getAttribute('data-att-kind') === 'image') {
        e.preventDefault();
        const rect = inlineAtt.getBoundingClientRect();
        const side = e.clientX < rect.left + rect.width / 2 ? 'left' : 'right';
        placeCaretAdjacentToAttachment(el, inlineAtt, side);
        onFocusEditor();
      }
      return;
    }

    // 点击附件左侧留白区域时将光标精准定位到该附件左侧
    const atts = Array.from(el.querySelectorAll<HTMLElement>('[data-inline-att="true"]'));
    for (const attEl of atts) {
      const rect = attEl.getBoundingClientRect();
      if (e.clientY >= rect.top - 4 && e.clientY <= rect.bottom + 4 && e.clientX <= rect.left + 4) {
        e.preventDefault();
        placeCaretAdjacentToAttachment(el, attEl, 'left');
        onFocusEditor();
        return;
      }
    }
  };

  const handleEditorDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeNote) return;
    const target = e.target as HTMLElement;
    const inlineAtt = target.closest('[data-inline-att="true"]') as HTMLElement | null;
    if (!inlineAtt) return;
    const attId = inlineAtt.getAttribute('data-att-id');
    const att =
      (activeNote.attachments ?? []).find((a) => a.id === attId) ??
      (attId ? attachmentMetaCacheRef.current.get(attId) : undefined);
    if (att && att.mimeType.startsWith('image/') && attachmentUrls[att.id]) {
      e.preventDefault();
      setPreviewImage({ name: att.name, url: attachmentUrls[att.id] });
    }
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const inlineAtt = target.closest('[data-inline-att="true"]') as HTMLElement | null;
    if (inlineAtt && activeNote) {
      const attId = inlineAtt.getAttribute('data-att-id');
      const att =
        (activeNote.attachments ?? []).find((a) => a.id === attId) ??
        (attId ? attachmentMetaCacheRef.current.get(attId) : undefined);
      if (att) {
        if (!att.mimeType.startsWith('image/')) {
          e.preventDefault();
          void handleDownloadAttachment(att);
        } else if (isTrashView && attachmentUrls[att.id]) {
          e.preventDefault();
          setPreviewImage({ name: att.name, url: attachmentUrls[att.id] });
        }
        return;
      }
    }
    const toggleBtn = target.closest('[data-checklist-toggle="true"]') as HTMLElement | null;
    if (toggleBtn && !isTrashView) {
      e.preventDefault();
      e.stopPropagation();
      const row = toggleBtn.closest('[data-checklist-item="true"]') as HTMLElement | null;
      if (row) {
        const nextChecked = row.getAttribute('data-checked') !== 'true';
        row.setAttribute('data-checked', nextChecked ? 'true' : 'false');
        toggleBtn.setAttribute('aria-checked', nextChecked ? 'true' : 'false');
        emitEditorChange();
      }
      return;
    }
    updateTableContext();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isTrashView || e.nativeEvent.isComposing || isComposingRef.current) return;
    if ((e.key === 'Enter' || e.key === ' ') && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      const sel = window.getSelection();
      const el = editorRef.current;
      if (sel && el && sel.rangeCount > 0 && sel.isCollapsed) {
        const block = findAncestor(
          sel.anchorNode,
          (n) => n.parentElement === el && n.tagName !== 'TABLE'
        );
        const lineText = (block?.textContent ?? '').replace(/\u200B/g, '').trim();
        if (block && lineText === '/ai') {
          e.preventDefault();
          block.innerHTML = '<br>';
          emitEditorChange();
          openAiPanel(true);
          return;
        }
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const sel = window.getSelection();
      const el = editorRef.current;
      if (!sel || !el || sel.rangeCount === 0) return;

      const row = findAncestor(
        sel.anchorNode,
        (n) => n.getAttribute('data-checklist-item') === 'true'
      );
      if (row) {
        e.preventDefault();
        const textSpan = row.querySelector('[data-checklist-text="true"]');
        const isEmpty = !textSpan || (textSpan.textContent ?? '').trim().length === 0;
        if (isEmpty) {
          const normalDiv = createEmptyParagraph();
          row.replaceWith(normalDiv);
          const r = document.createRange();
          r.selectNodeContents(normalDiv);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        } else {
          const nextRow = buildChecklistRowElement(false, '');
          row.after(nextRow);
          const nextSpan = nextRow.querySelector('[data-checklist-text="true"]');
          if (nextSpan) {
            const r = document.createRange();
            r.selectNodeContents(nextSpan);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          }
        }
        emitEditorChange();
        return;
      }

      // 标题块末尾敲回车自动切换为正文段落
      const heading = findAncestor(
        sel.anchorNode,
        (n) => n.parentElement === el && (n.tagName === 'H1' || n.tagName === 'H2' || n.tagName === 'H3')
      );
      if (heading && sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        const tailRange = document.createRange();
        tailRange.selectNodeContents(heading);
        tailRange.setStart(range.endContainer, range.endOffset);
        if (tailRange.toString().length === 0) {
          e.preventDefault();
          const bodyLine = createEmptyParagraph();
          heading.after(bodyLine);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(bodyLine);
          nextRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          emitEditorChange();
        }
      }
    }
  };

  const toolbarBtnClass = systemDark
    ? 'text-white/84 hover:bg-white/[0.12] disabled:opacity-35 disabled:cursor-default'
    : 'text-[#1c1c1e]/82 hover:bg-black/[0.05] disabled:opacity-35 disabled:cursor-default';

  const toolbarGroupClass = systemDark
    ? 'bg-[#2c2c2e] ring-1 ring-inset ring-white/[0.10] shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
    : 'bg-white ring-1 ring-inset ring-black/[0.05] shadow-[0_2px_10px_rgba(0,0,0,0.06),0_0.5px_1.5px_rgba(0,0,0,0.04)]';

  const accentColor = systemDark ? '#ffd60a' : '#ffb340';

  useEffect(() => {
    const list = activeNote?.attachments ?? [];
    if (list.length === 0) {
      setAttachmentUrls({});
      return;
    }
    let cancelled = false;
    void Promise.all(
      list.map(async (att) => {
        const url = await loadImageFromDB(att.id);
        return [att.id, url] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [id, url] of pairs) {
        if (url) next[id] = url;
      }
      setAttachmentUrls(next);
    });
    return () => {
      cancelled = true;
    };
  }, [activeNote?.id, activeNote?.attachments]);

  const showNotice = useCallback((msg: string) => {
    setAttachmentNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setAttachmentNotice(''), 2400);
  }, []);

  useEffect(() => {
    const el = editorRef.current;
    if (!el || !activeNote) return;

    el.querySelectorAll<HTMLElement>('[data-inline-att="true"]').forEach((node) => {
      const attId = node.getAttribute('data-att-id');
      if (!attId) return;
      const url = attachmentUrls[attId];
      const kind = node.getAttribute('data-att-kind');
      if (kind === 'image' && url) {
        let img = node.querySelector('img');
        if (!img) {
          img = document.createElement('img');
          img.setAttribute('alt', node.getAttribute('data-att-name') ?? '');
          img.setAttribute('draggable', 'false');
          node.appendChild(img);
        }
        if (img.getAttribute('src') !== url) {
          img.src = url;
        }
      }
    });
  }, [activeNote?.id, attachmentUrls]);

  const handleAttachFiles = useCallback(
    async (files: FileList | File[]) => {
      if (!activeNote || isTrashView) return;
      const targetNoteId = activeNote.id;
      const list = Array.from(files);
      if (list.length === 0) return;

      const added: NoteAttachment[] = [];
      const insertedNodes: HTMLSpanElement[] = [];
      for (const file of list) {
        if (file.size > MAX_ATTACHMENT_BYTES) {
          showNotice(t.notepadAttachmentTooLarge);
          continue;
        }
        try {
          const dataUrl = await readFileAsDataUrl(file);
          const id = `noteatt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
          await saveImageToDB(id, dataUrl);
          const att: NoteAttachment = {
            id,
            name: file.name || `image-${Date.now()}.png`,
            mimeType: file.type || 'application/octet-stream',
            size: file.size,
            createdAt: Date.now(),
            viewSize: 'large',
          };
          added.push(att);
          attachmentMetaCacheRef.current.set(id, att);
          setAttachmentUrls((prev) => ({ ...prev, [id]: dataUrl }));
          insertedNodes.push(buildInlineAttachmentNode(att, dataUrl));
        } catch {
          // 忽略单个文件写入异常
        }
      }

      if (added.length === 0) return;
      const el = editorRef.current;
      if (!el || loadedNoteRef.current?.id !== targetNoteId) return;

      const sel = ensureFocusInsideEditor();
      const buildInlineFragment = (): { frag: DocumentFragment; lastCaretText: Text | null } => {
        const frag = document.createDocumentFragment();
        let lastCaretText: Text | null = null;
        for (const node of insertedNodes) {
          frag.appendChild(document.createTextNode('\u200B'));
          frag.appendChild(node);
          const afterCaret = document.createTextNode('\u200B');
          frag.appendChild(afterCaret);
          lastCaretText = afterCaret;
        }
        return { frag, lastCaretText };
      };

      const headingAncestor =
        sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)
          ? findAncestor(
              sel.anchorNode,
              (n) =>
                n.parentElement === el &&
                (n.tagName === 'H1' || n.tagName === 'H2' || n.tagName === 'H3')
            )
          : null;

      let caretTarget: Text | null = null;

      if (headingAncestor) {
        // 光标位于标题行时跳出标题，在下方新建正文行插入附件，左右均可继续输入
        const line = document.createElement('div');
        const { frag, lastCaretText } = buildInlineFragment();
        line.appendChild(frag);
        headingAncestor.after(line);
        caretTarget = lastCaretText;
      } else if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        if (!range.collapsed) {
          range.deleteContents();
        }
        const { frag, lastCaretText } = buildInlineFragment();
        range.insertNode(frag);
        caretTarget = lastCaretText;
      } else {
        const line = document.createElement('div');
        const { frag, lastCaretText } = buildInlineFragment();
        line.appendChild(frag);
        el.appendChild(line);
        caretTarget = lastCaretText;
      }

      if (sel && caretTarget) {
        const afterRange = document.createRange();
        afterRange.setStart(caretTarget, caretTarget.length);
        afterRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(afterRange);
      }

      emitEditorChange();
    },
    [activeNote, isTrashView, showNotice, t.notepadAttachmentTooLarge, emitEditorChange]
  );

  const handleRemoveAttachment = useCallback(
    (attId: string) => {
      if (!activeNote || isTrashView) return;
      const el = editorRef.current;
      if (el) {
        const inlineNode = el.querySelector(`[data-inline-att="true"][data-att-id="${attId}"]`);
        if (inlineNode) {
          inlineNode.remove();
        }
      }
      emitEditorChange();
    },
    [activeNote, isTrashView, emitEditorChange]
  );

  const handleDownloadAttachment = useCallback(
    async (att: NoteAttachment) => {
      const url = attachmentUrls[att.id] || (await loadImageFromDB(att.id));
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      a.download = att.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    },
    [attachmentUrls]
  );

  useEffect(() => {
    if (!attCtx) return;
    const onDocDown = (e: MouseEvent) => {
      if (attCtxRef.current && !attCtxRef.current.contains(e.target as Node)) {
        setAttCtx(null);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [attCtx]);

  useEffect(() => {
    if (!previewImage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPreviewImage(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [previewImage]);

  const handleToggleAttachmentSize = useCallback(
    (attId: string, nextSize: 'small' | 'large') => {
      if (!activeNote || isTrashView) return;
      const el = editorRef.current;
      if (el) {
        const inlineNode = el.querySelector(`[data-inline-att="true"][data-att-id="${attId}"]`);
        if (inlineNode) {
          inlineNode.setAttribute('data-att-view', nextSize);
        }
      }
      const cached = attachmentMetaCacheRef.current.get(attId);
      if (cached) {
        attachmentMetaCacheRef.current.set(attId, { ...cached, viewSize: nextSize });
      }
      emitEditorChange();
    },
    [activeNote, isTrashView, emitEditorChange]
  );

  const filterLabelMap: Record<NoteFilterTag, string> = {
    checklist: t.notepadFilterChecklist,
    table: t.notepadFilterTable,
    pinned: t.notepadFilterPinned,
    attachment: t.notepadFilterAttachment,
  };

  return (
    <main
      style={{ '--notes-check-stroke': systemDark ? '#2c2c2e' : '#ffffff' } as React.CSSProperties}
      className={`relative flex min-w-0 flex-1 flex-col overflow-hidden ${
        systemDark ? 'bg-[#1c1c1e]' : 'bg-white'
      }`}
    >
      <header className="flex h-[56px] shrink-0 items-center justify-between gap-2.5 px-3.5 select-none">
        <button
          type="button"
          onClick={onNewNote}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${toolbarGroupClass} ${toolbarBtnClass}`}
          aria-label={t.newNote}
          title={t.newNote}
        >
          <SquarePen className="h-[16px] w-[16px] stroke-[1.7]" />
        </button>

        <div className="flex flex-1 items-center justify-center min-w-0">
          <div className={`flex h-9 items-center rounded-full px-1.5 gap-0.5 ${toolbarGroupClass}`}>
            <div className="relative" ref={formatRef}>
              <button
                type="button"
                disabled={!activeNote || isTrashView}
                onClick={() => setFormatOpen((v) => !v)}
                className={`flex h-7 items-center rounded-full px-2.5 text-[12.5px] font-medium transition cursor-pointer ${toolbarBtnClass}`}
                aria-label={t.notepadFormat}
                title={t.notepadFormat}
              >
                {t.notepadFormat}
              </button>

              {formatOpen && (
                <div
                  className={`absolute left-0 top-full z-40 mt-1.5 w-[224px] rounded-[12px] border p-2 shadow-xl ${
                    systemDark
                      ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                      : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                  }`}
                >
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['h1', t.notepadFormatTitle, 'text-[14px] font-bold'],
                        ['h2', t.notepadFormatSubheading, 'text-[12.5px] font-semibold'],
                        ['h3', t.notepadFormatHeading, 'text-[12px] font-semibold'],
                        ['div', t.notepadFormatBody, 'text-[12px] font-normal'],
                        ['pre', t.notepadFormatMono, 'text-[11px] font-mono'],
                      ] as const
                    ).map(([tag, label, cls]) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => applyFormatBlock(tag)}
                        className={`rounded-[6px] px-1.5 py-1.5 text-center transition cursor-pointer ${cls} ${
                          systemDark ? 'hover:bg-white/[0.12]' : 'hover:bg-black/[0.06]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className={`my-2 h-px ${systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.07]'}`} />

                  <div className="grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      onClick={() => applyInlineCommand('bold')}
                      className={`flex h-7 items-center justify-center rounded-[6px] cursor-pointer ${toolbarBtnClass}`}
                      title={t.notepadFormatBold}
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyInlineCommand('italic')}
                      className={`flex h-7 items-center justify-center rounded-[6px] cursor-pointer ${toolbarBtnClass}`}
                      title={t.notepadFormatItalic}
                    >
                      <Italic className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyInlineCommand('underline')}
                      className={`flex h-7 items-center justify-center rounded-[6px] cursor-pointer ${toolbarBtnClass}`}
                      title={t.notepadFormatUnderline}
                    >
                      <Underline className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyInlineCommand('strikeThrough')}
                      className={`flex h-7 items-center justify-center rounded-[6px] cursor-pointer ${toolbarBtnClass}`}
                      title={t.notepadFormatStrike}
                    >
                      <Strikethrough className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className={`my-2 h-px ${systemDark ? 'bg-white/[0.1]' : 'bg-black/[0.07]'}`} />

                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => applyList('bullet')}
                      className={`flex h-7 items-center justify-center gap-1 rounded-[6px] text-[11px] cursor-pointer ${toolbarBtnClass}`}
                      title={t.notepadFormatBullet}
                    >
                      <List className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyList('dashed')}
                      className={`flex h-7 items-center justify-center gap-1 rounded-[6px] text-[11px] cursor-pointer ${toolbarBtnClass}`}
                      title={t.notepadFormatDashed}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyList('ordered')}
                      className={`flex h-7 items-center justify-center gap-1 rounded-[6px] text-[11px] cursor-pointer ${toolbarBtnClass}`}
                      title={t.notepadFormatNumbered}
                    >
                      <ListOrdered className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!activeNote || isTrashView}
              onClick={handleInsertChecklist}
              className={`flex h-7 w-8 items-center justify-center rounded-full transition cursor-pointer ${toolbarBtnClass}`}
              aria-label={t.notepadChecklist}
              title={t.notepadChecklist}
            >
              <ChecklistToolbarIcon className="h-[17px] w-[17px]" />
            </button>
            <button
              type="button"
              disabled={!activeNote || isTrashView}
              onClick={handleInsertTable}
              className={`flex h-7 w-8 items-center justify-center rounded-full transition cursor-pointer ${toolbarBtnClass}`}
              aria-label={t.notepadTable}
              title={t.notepadTable}
            >
              <Table2 className="h-[15.5px] w-[15.5px] stroke-[1.6]" />
            </button>
            <button
              type="button"
              disabled={!activeNote || isTrashView}
              onClick={() => fileInputRef.current?.click()}
              className={`flex h-7 w-8 items-center justify-center rounded-full transition cursor-pointer ${toolbarBtnClass}`}
              aria-label={t.notepadAttachment}
              title={t.notepadAttachment}
            >
              <Paperclip className="h-[15px] w-[15px] stroke-[1.65]" />
            </button>
            <button
              type="button"
              disabled={!activeNote || isTrashView}
              onClick={() => openAiPanel()}
              className={`flex h-7 w-8 items-center justify-center rounded-full transition cursor-pointer ${
                aiPanelOpen
                  ? systemDark
                    ? 'bg-[#ffd60a]/22 text-[#ffd60a]'
                    : 'bg-[#ffcc00]/26 text-[#a97d4f]'
                  : toolbarBtnClass
              }`}
              aria-label={t.notepadAiTitle}
              title={t.notepadAiButtonTooltip}
            >
              <Sparkles className="h-[14.5px] w-[14.5px] stroke-[1.75]" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleAttachFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className={`flex h-9 shrink-0 items-center rounded-full px-1 gap-0.5 ${toolbarGroupClass}`}>
            <div className="relative" ref={shareRef}>
              <button
                type="button"
                disabled={!activeNote}
                onClick={() => {
                  setMoreMenuOpen(false);
                  setShareOpen((v) => !v);
                }}
                className={`flex h-7 w-8 items-center justify-center rounded-full transition cursor-pointer ${
                  copied
                    ? systemDark
                      ? 'text-[#30d158]'
                      : 'text-[#248a3d]'
                    : toolbarBtnClass
                }`}
                aria-label={t.notepadShareTitle}
                title={t.notepadShareTitle}
              >
                {copied ? (
                  <Check className="h-[15px] w-[15px] stroke-[2.2]" />
                ) : (
                  <Share className="h-[15px] w-[15px] stroke-[1.65]" />
                )}
              </button>

              {shareOpen && activeNote && (
                <div
                  className={`absolute right-0 top-full z-40 mt-1.5 min-w-[208px] rounded-[12px] border p-1 shadow-xl ${
                    systemDark
                      ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                      : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShareOpen(false);
                      onCopyNote();
                    }}
                    className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <Copy className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadCopyNote}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShareOpen(false);
                      void navigator.clipboard.writeText(noteToMarkdown(activeNote));
                    }}
                    className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <FileCode2 className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadExportCopyMarkdown}</span>
                  </button>

                  <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />

                  <button
                    type="button"
                    onClick={() => {
                      setShareOpen(false);
                      commitEditorNow(false);
                      void exportNoteAsImage(
                        loadedNoteRef.current ?? activeNote,
                        lang,
                        systemDark,
                        t.notepadDefaultFolder,
                        attachmentUrls
                      );
                    }}
                    className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadExportImage}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShareOpen(false);
                      commitEditorNow(false);
                      void printNoteClean(
                        loadedNoteRef.current ?? activeNote,
                        lang,
                        t.notepadDefaultFolder,
                        attachmentUrls
                      );
                    }}
                    className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <Printer className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadExportPdf}</span>
                  </button>

                  <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />

                  <button
                    type="button"
                    onClick={() => {
                      setShareOpen(false);
                      downloadTextFile(
                        `${getSafeNoteFilename(activeNote, t.notepadDefaultFolder)}.md`,
                        noteToMarkdown(activeNote),
                        'text/markdown;charset=utf-8'
                      );
                    }}
                    className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <FileCode2 className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadExportMarkdown}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShareOpen(false);
                      downloadTextFile(
                        `${getSafeNoteFilename(activeNote, t.notepadDefaultFolder)}.txt`,
                        activeNote.text,
                        'text/plain;charset=utf-8'
                      );
                    }}
                    className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadExportTxt}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShareOpen(false);
                      commitEditorNow(false);
                      const target = loadedNoteRef.current ?? activeNote;
                      void noteToStandaloneHtml(
                        target,
                        lang,
                        t.notepadDefaultFolder,
                        attachmentUrls
                      ).then((html) => {
                        downloadTextFile(
                          `${getSafeNoteFilename(target, t.notepadDefaultFolder)}.html`,
                          html,
                          'text/html;charset=utf-8'
                        );
                      });
                    }}
                    className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 opacity-75" />
                    <span>{t.notepadExportHtml}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                disabled={!activeNote}
                onClick={() => setMoreMenuOpen((v) => !v)}
                className={`flex h-7 w-8 items-center justify-center rounded-full transition cursor-pointer ${toolbarBtnClass}`}
                aria-label={t.notepadMore}
                title={t.notepadMore}
              >
                <MoreHorizontal className="h-[16px] w-[16px]" />
              </button>

              {moreMenuOpen && activeNote && (
                <div
                  className={`absolute right-0 top-full z-40 mt-1.5 min-w-[168px] rounded-[12px] border p-1 shadow-xl ${
                    systemDark
                      ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                      : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                  }`}
                >
                  {isTrashView ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onRestoreNote(activeNote.id);
                      }}
                      className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                        systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                      }`}
                    >
                      <RotateCcw className="h-3.5 w-3.5 opacity-75" />
                      <span>{t.notepadRestoreNote}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onTogglePinNote(activeNote.id);
                        }}
                        className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                          systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                        }`}
                      >
                        <Pin
                          className="h-3.5 w-3.5"
                          style={{ color: activeNote.pinned ? accentColor : undefined }}
                        />
                        <span>
                          {activeNote.pinned ? t.notepadUnpinInList : t.notepadPinInList}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onCopyNote();
                        }}
                        className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                          systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                        }`}
                      >
                        <Copy className="h-3.5 w-3.5 opacity-75" />
                        <span>{t.notepadCopyNote}</span>
                      </button>
                    </>
                  )}
                  <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onDeleteNote();
                    }}
                    className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark
                        ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                        : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{isTrashView ? t.notepadDeletePermanently : t.delete}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div ref={searchWrapRef} className="relative">
            <div
              className={`flex h-9 w-[clamp(146px,22vw,224px)] min-w-[126px] items-center rounded-full px-3 transition ${toolbarGroupClass} ${
                systemDark
                  ? 'focus-within:ring-[2px] focus-within:ring-[#ffcc00]/55'
                  : 'focus-within:ring-[2px] focus-within:ring-[#ffb340]/45'
              }`}
            >
              <Search
                className={`mr-1.5 h-[13.5px] w-[13.5px] shrink-0 ${
                  systemDark ? 'text-white/46' : 'text-black/42'
                }`}
              />
              {filterTag && (
                <button
                  type="button"
                  onClick={() => onFilterTagChange(null)}
                  className={`mr-1 inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                    systemDark ? 'bg-[#ffcc00]/22 text-[#ffcc00]' : 'bg-[#f7f6af] text-[#5a4200]'
                  }`}
                >
                  <span>{t.notepadFilterLabel}</span>
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={filterTag ? '' : t.notepadSearchPlaceholder}
                className={`w-full min-w-0 bg-transparent text-[12.5px] outline-none ${
                  systemDark
                    ? 'text-white/92 placeholder:text-white/40'
                    : 'text-[#1c1c1e] placeholder:text-black/38'
                }`}
              />
              {(searchQuery || filterTag) && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    onFilterTagChange(null);
                  }}
                  className={`ml-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full cursor-pointer ${
                    systemDark
                      ? 'bg-white/24 text-[#1c1c1e] hover:bg-white/36'
                      : 'bg-black/22 text-white hover:bg-black/34'
                  }`}
                  aria-label={t.notepadClearSearch}
                >
                  <X className="h-2.5 w-2.5 stroke-[2.5]" />
                </button>
              )}
            </div>

            {searchFocused && !searchQuery && !filterTag && (
              <div
                className={`absolute right-0 top-full z-40 mt-1.5 min-w-[200px] rounded-[10px] border p-1 shadow-xl ${
                  systemDark
                    ? 'border-white/[0.12] bg-[#2c2c2e] text-white/90'
                    : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                }`}
              >
                {(
                  [
                    ['checklist', ChecklistToolbarIcon],
                    ['table', Table2],
                    ['attachment', Paperclip],
                    ['pinned', Pin],
                  ] as const
                ).map(([tag, Icon]) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      onFilterTagChange(tag);
                      setSearchFocused(false);
                    }}
                    className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" style={{ color: accentColor }} />
                    <span>{filterLabelMap[tag]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {isTrashView && activeNote && (
        <div
          className={`flex shrink-0 items-center justify-between gap-2 border-b px-5 py-2 text-[12px] ${
            systemDark
              ? 'border-white/[0.07] bg-white/[0.04] text-white/72'
              : 'border-black/[0.06] bg-[#f2f2f7] text-black/62'
          }`}
        >
          <span>{t.notepadTrashNotice}</span>
          <button
            type="button"
            onClick={() => onRestoreNote(activeNote.id)}
            className="shrink-0 font-medium cursor-pointer hover:underline"
            style={{ color: accentColor }}
          >
            {t.notepadRestoreNote}
          </button>
        </div>
      )}

      {activeTableCell && !isTrashView && (
        <div
          className={`flex shrink-0 items-center gap-1.5 border-b px-5 py-1.5 text-[11.5px] ${
            systemDark
              ? 'border-white/[0.07] bg-white/[0.035] text-white/78'
              : 'border-black/[0.05] bg-[#f2f2f7] text-black/72'
          }`}
        >
          <Table2 className="h-3.5 w-3.5 opacity-60 mr-0.5" />
          {(
            [
              ['addRow', t.notepadTableAddRow],
              ['addCol', t.notepadTableAddCol],
              ['delRow', t.notepadTableDelRow],
              ['delCol', t.notepadTableDelCol],
              ['delTable', t.notepadTableDelete],
            ] as const
          ).map(([action, label]) => (
            <button
              key={action}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleTableAction(action)}
              className={`rounded-[5px] px-2 py-0.5 transition cursor-pointer ${
                action === 'delTable'
                  ? systemDark
                    ? 'text-[#ff6961] hover:bg-[#ff453a]/16'
                    : 'text-[#d70015] hover:bg-[#ff3b30]/10'
                  : systemDark
                  ? 'hover:bg-white/[0.1]'
                  : 'hover:bg-black/[0.06]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div
        ref={editorScrollRef}
        className={`relative flex flex-1 min-h-0 flex-col overflow-y-auto pb-6 pt-3 cursor-text ${
          isDraggingFile
            ? systemDark
              ? 'ring-2 ring-inset ring-[#ffd60a]/60 bg-[#ffd60a]/5'
              : 'ring-2 ring-inset ring-[#ffb340]/60 bg-[#f7f6af]/15'
            : ''
        }`}
        onDragStart={() => {
          internalDragRef.current = true;
        }}
        onDragEnd={() => {
          internalDragRef.current = false;
          setIsDraggingFile(false);
        }}
        onDragOver={(e) => {
          if (!activeNote || isTrashView || internalDragRef.current) return;
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setIsDraggingFile(true);
          }
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          setIsDraggingFile(false);
          if (!activeNote || isTrashView || internalDragRef.current) {
            internalDragRef.current = false;
            return;
          }
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            void handleAttachFiles(e.dataTransfer.files);
          }
        }}
      >
        {isDraggingFile && (
          <div className="pointer-events-none sticky top-2 z-20 mx-auto mb-2 rounded-full bg-[#ffcc00] px-3.5 py-1 text-[12px] font-medium text-white shadow">
            {t.notepadAttachmentDropHint}
          </div>
        )}
        {attachmentNotice && (
          <div
            className={`mx-auto mb-2 shrink-0 rounded-full px-3 py-1 text-[11.5px] font-medium ${
              systemDark ? 'bg-[#ff453a]/20 text-[#ff6961]' : 'bg-[#ff3b30]/12 text-[#d70015]'
            }`}
          >
            {attachmentNotice}
          </div>
        )}
        {activeNote ? (
          <>
            <div
              className={`mb-3.5 shrink-0 px-7 text-center text-[11.5px] font-medium tabular-nums select-none ${
                systemDark ? 'text-white/44' : 'text-black/42'
              }`}
            >
              {formatLongDateTime(getNoteTime(activeNote), lang)}
            </div>
            <div
              ref={editorRef}
              contentEditable={!isTrashView}
              suppressContentEditableWarning
              onFocus={onFocusEditor}
              onBlur={() => commitEditorNow(false)}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isComposingRef.current = false;
                scheduleEditorCommit();
              }}
              onInput={scheduleEditorCommit}
              onMouseDown={handleEditorMouseDown}
              onDoubleClick={handleEditorDoubleClick}
              onClick={handleEditorClick}
              onKeyUp={updateTableContext}
              onKeyDown={handleEditorKeyDown}
              onPaste={(e) => {
                if (!activeNote || isTrashView) return;
                const items = Array.from(e.clipboardData.items ?? []);
                const pastedFiles = items
                  .filter((it) => it.kind === 'file')
                  .map((it) => it.getAsFile())
                  .filter((f): f is File => Boolean(f));
                if (pastedFiles.length > 0) {
                  e.preventDefault();
                  void handleAttachFiles(pastedFiles);
                  return;
                }
                const html = e.clipboardData.getData('text/html');
                if (html && html.trim().length > 0) {
                  e.preventDefault();
                  const cleaned = sanitizeNoteHtml(html);
                  if (cleaned) {
                    document.execCommand('insertHTML', false, cleaned);
                    emitEditorChange();
                  }
                  return;
                }
                const plain = e.clipboardData.getData('text/plain');
                if (plain) {
                  e.preventDefault();
                  document.execCommand('insertText', false, plain);
                  emitEditorChange();
                }
              }}
              onContextMenu={(e) => {
                if (!activeNote || isTrashView) return;
                const target = e.target as HTMLElement | null;
                const inlineAtt = target?.closest('[data-inline-att="true"]') as HTMLElement | null;
                if (inlineAtt) {
                  const attId = inlineAtt.getAttribute('data-att-id');
                  const att =
                    (activeNote.attachments ?? []).find((a) => a.id === attId) ??
                    (attId ? attachmentMetaCacheRef.current.get(attId) : undefined);
                  if (att) {
                    e.preventDefault();
                    e.stopPropagation();
                    setEditorCtx(null);
                    setAttCtx({ att, x: e.clientX, y: e.clientY });
                    return;
                  }
                }
                e.preventDefault();
                updateTableContext();
                const cell = target?.closest('td, th') as HTMLTableCellElement | null;
                if (cell && editorRef.current?.contains(cell)) {
                  setActiveTableCell(cell);
                }
                setEditorSubmenu(null);
                setEditorCtx({
                  x: e.clientX,
                  y: e.clientY,
                  inTable: Boolean(cell && editorRef.current?.contains(cell)),
                });
              }}
              data-placeholder={t.notePlaceholder}
              className={`tabos-notes-editor min-h-[42px] shrink-0 px-7 outline-none text-[14px] leading-[1.68] cursor-text ${
                systemDark ? 'text-white/90 caret-[#ffcc00]' : 'text-[#1c1c1e] caret-[#ffb340]'
              }`}
            />
            <div
              className="flex-1 min-h-[80px] cursor-text"
              onClick={() => {
                if (!isTrashView) {
                  ensureFocusAtEnd();
                }
              }}
            />
          </>
        ) : (
          <div
            className={`flex h-full flex-col items-center justify-center gap-3 text-[13.5px] ${
              systemDark ? 'text-white/34' : 'text-black/32'
            }`}
          >
            <span>{hasSearchOrFilter ? t.notepadNoResults : t.notepadNoNotes}</span>
            {!hasSearchOrFilter && !isTrashView && (
              <button
                type="button"
                onClick={onNewNote}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition active:scale-95 cursor-pointer ${
                  systemDark
                    ? 'bg-[#ffcc00]/90 text-black hover:bg-[#ffd60a]'
                    : 'bg-[#f5b700] text-black hover:bg-[#e8c511]'
                }`}
              >
                <SquarePen className="h-3.5 w-3.5" />
                <span>{t.newNote}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {aiPanelOpen && activeNote && !isTrashView && (
        <NotesAiPanel
          systemDark={systemDark}
          aiReady={aiReady}
          hasSelection={Boolean(aiSelectionText)}
          busy={aiBusy}
          resultText={aiResultText}
          errorText={aiErrorText}
          lastAction={aiLastAction}
          onClose={() => {
            stopAiStream();
            setAiPanelOpen(false);
          }}
          onRunPreset={(action) => void runAiTask(action)}
          onRunCustom={(customPrompt) => void runAiTask('custom', customPrompt)}
          onStop={stopAiStream}
          onReplace={() => handleAiApply('replace')}
          onInsertBelow={() => handleAiApply('insert')}
          onCopyResult={() => {
            if (aiResultText) void navigator.clipboard.writeText(aiResultText);
          }}
          onRetry={() => {
            if (aiLastAction) void runAiTask(aiLastAction, aiLastCustomPrompt);
          }}
          onDiscardResult={() => {
            setAiResultText('');
            setAiErrorText('');
          }}
          onExtractActions={handleExtractActionsToAssistant}
          onOpenAiSettings={onOpenAiSettings}
        />
      )}

      {editorCtx && activeNote && !isTrashView && createPortal(
        <div
          ref={editorCtxRef}
          style={{
            left: Math.min(editorCtx.x, window.innerWidth - 210),
            top: Math.min(editorCtx.y, window.innerHeight - 360),
          }}
          className={`fixed z-[10050] min-w-[178px] rounded-[11px] border p-1 shadow-xl ${
            systemDark
              ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
              : 'border-black/[0.08] bg-white text-[#1c1c1e]'
          }`}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setEditorCtx(null);
              void handleClipboardCmd('cut');
            }}
            className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
              systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
            }`}
          >
            {t.notepadCtxCut}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setEditorCtx(null);
              void handleClipboardCmd('copy');
            }}
            className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
              systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
            }`}
          >
            {t.notepadCtxCopy}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setEditorCtx(null);
              void handleClipboardCmd('paste');
            }}
            className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
              systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
            }`}
          >
            {t.notepadCtxPaste}
          </button>

          <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />

          <div
            className="relative"
            onMouseEnter={() => setEditorSubmenu('style')}
            onMouseLeave={() => setEditorSubmenu((cur) => (cur === 'style' ? null : cur))}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setEditorSubmenu((cur) => (cur === 'style' ? null : 'style'))}
              className={`flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
              }`}
            >
              <span>{t.notepadCtxParagraphStyle}</span>
              <ChevronRight className="h-3.5 w-3.5 opacity-55" />
            </button>
            {editorSubmenu === 'style' && (
              <div
                className={`absolute left-full top-0 ml-1 min-w-[144px] rounded-[11px] border p-1 shadow-xl ${
                  systemDark
                    ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                    : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                }`}
              >
                {(
                  [
                    ['h1', t.notepadFormatTitle],
                    ['h2', t.notepadFormatSubheading],
                    ['h3', t.notepadFormatHeading],
                    ['div', t.notepadFormatBody],
                    ['pre', t.notepadFormatMono],
                  ] as const
                ).map(([tag, label]) => (
                  <button
                    key={tag}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setEditorCtx(null);
                      setEditorSubmenu(null);
                      applyFormatBlock(tag);
                    }}
                    className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                {(
                  [
                    ['bullet', t.notepadFormatBullet],
                    ['dashed', t.notepadFormatDashed],
                    ['ordered', t.notepadFormatNumbered],
                  ] as const
                ).map(([listType, label]) => (
                  <button
                    key={listType}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setEditorCtx(null);
                      setEditorSubmenu(null);
                      applyList(listType);
                    }}
                    className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setEditorCtx(null);
              handleInsertChecklist();
            }}
            className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
              systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
            }`}
          >
            {t.notepadChecklist}
          </button>

          {editorCtx.inTable ? (
            <>
              <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
              {(
                [
                  ['addRow', t.notepadTableAddRow],
                  ['addCol', t.notepadTableAddCol],
                  ['delRow', t.notepadTableDelRow],
                  ['delCol', t.notepadTableDelCol],
                  ['delTable', t.notepadTableDelete],
                ] as const
              ).map(([act, label]) => (
                <button
                  key={act}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setEditorCtx(null);
                    handleTableAction(act);
                  }}
                  className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                    act === 'delTable'
                      ? systemDark
                        ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                        : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                      : systemDark
                      ? 'hover:bg-white/[0.1]'
                      : 'hover:bg-black/[0.05]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </>
          ) : (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setEditorCtx(null);
                handleInsertTable();
              }}
              className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
              }`}
            >
              {t.notepadCtxInsertTable}
            </button>
          )}

          <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />

          <div
            className="relative"
            onMouseEnter={() => setEditorSubmenu('font')}
            onMouseLeave={() => setEditorSubmenu((cur) => (cur === 'font' ? null : cur))}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setEditorSubmenu((cur) => (cur === 'font' ? null : 'font'))}
              className={`flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
              }`}
            >
              <span>{t.notepadCtxFont}</span>
              <ChevronRight className="h-3.5 w-3.5 opacity-55" />
            </button>
            {editorSubmenu === 'font' && (
              <div
                className={`absolute left-full top-0 ml-1 min-w-[126px] rounded-[11px] border p-1 shadow-xl ${
                  systemDark
                    ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                    : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                }`}
              >
                {(
                  [
                    ['bold', t.notepadFormatBold],
                    ['italic', t.notepadFormatItalic],
                    ['underline', t.notepadFormatUnderline],
                    ['strikeThrough', t.notepadFormatStrike],
                  ] as const
                ).map(([cmd, label]) => (
                  <button
                    key={cmd}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setEditorCtx(null);
                      setEditorSubmenu(null);
                      applyInlineCommand(cmd);
                    }}
                    className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            className="relative"
            onMouseEnter={() => setEditorSubmenu('transform')}
            onMouseLeave={() => setEditorSubmenu((cur) => (cur === 'transform' ? null : cur))}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setEditorSubmenu((cur) => (cur === 'transform' ? null : 'transform'))}
              className={`flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
              }`}
            >
              <span>{t.notepadCtxTransform}</span>
              <ChevronRight className="h-3.5 w-3.5 opacity-55" />
            </button>
            {editorSubmenu === 'transform' && (
              <div
                className={`absolute left-full top-0 ml-1 min-w-[126px] rounded-[11px] border p-1 shadow-xl ${
                  systemDark
                    ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                    : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                }`}
              >
                {(
                  [
                    ['upper', t.notepadCtxUppercase],
                    ['lower', t.notepadCtxLowercase],
                    ['capitalize', t.notepadCtxCapitalize],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setEditorCtx(null);
                      setEditorSubmenu(null);
                      handleTextTransform(mode);
                    }}
                    className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setEditorCtx(null);
              document.execCommand('removeFormat', false);
              emitEditorChange();
            }}
            className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
              systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
            }`}
          >
            {t.notepadCtxClearStyle}
          </button>

          <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />

          <div
            className="relative"
            onMouseEnter={() => setEditorSubmenu('ai')}
            onMouseLeave={() => setEditorSubmenu((cur) => (cur === 'ai' ? null : cur))}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setEditorSubmenu((cur) => (cur === 'ai' ? null : 'ai'))}
              className={`flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-[12.5px] font-medium cursor-pointer ${
                systemDark ? 'text-[#ffd60a] hover:bg-[#ffd60a]/14' : 'text-[#a97d4f] hover:bg-[#ffcc00]/18'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{t.notepadAiCtxMenuLabel}</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 opacity-65" />
            </button>
            {editorSubmenu === 'ai' && (
              <div
                className={`absolute left-full bottom-0 ml-1 min-w-[144px] rounded-[11px] border p-1 shadow-xl ${
                  systemDark
                    ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                    : 'border-black/[0.08] bg-white text-[#1c1c1e]'
                }`}
              >
                {(
                  [
                    ['polish', t.notepadAiActionPolish],
                    ['shorten', t.notepadAiActionShorten],
                    ['expand', t.notepadAiActionExpand],
                    ['fix_typos', t.notepadAiActionFixTypos],
                    ['summarize', t.notepadAiActionSummarize],
                    ['title', t.notepadAiActionTitle],
                    ['checklist', t.notepadAiActionChecklist],
                    ['table', t.notepadAiActionTable],
                    ['continue', t.notepadAiActionContinue],
                  ] as const
                ).map(([act, label]) => (
                  <button
                    key={act}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const captured = captureAiSelection();
                      setEditorCtx(null);
                      setEditorSubmenu(null);
                      void runAiTask(act, '', captured);
                    }}
                    className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                      systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {onSendToAiAssistant && (
                  <>
                    <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setEditorCtx(null);
                        setEditorSubmenu(null);
                        handleExtractActionsToAssistant();
                      }}
                      className={`flex w-full items-center rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                        systemDark ? 'text-[#1ea5fc] hover:bg-[#0a84ff]/16' : 'text-[#007aff] hover:bg-[#007aff]/10'
                      }`}
                    >
                      {t.notepadAiExtractActions}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {attCtx &&
        createPortal(
          <div
            ref={attCtxRef}
            style={{
              left: Math.min(attCtx.x, window.innerWidth - 190),
              top: Math.min(attCtx.y, window.innerHeight - 200),
            }}
            className={`fixed z-[10050] min-w-[168px] rounded-[11px] border p-1 shadow-xl ${
              systemDark
                ? 'border-white/[0.12] bg-[#2c2c2e] text-white/92'
                : 'border-black/[0.08] bg-white text-[#1c1c1e]'
            }`}
          >
            {attCtx.att.mimeType.startsWith('image/') && attachmentUrls[attCtx.att.id] && (
              <button
                type="button"
                onClick={() => {
                  const target = attCtx.att;
                  setAttCtx(null);
                  setPreviewImage({ name: target.name, url: attachmentUrls[target.id] });
                }}
                className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                  systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5 opacity-75" />
                <span>{t.notepadAttachmentQuickLook}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const target = attCtx.att;
                setAttCtx(null);
                void handleDownloadAttachment(target);
              }}
              className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
              }`}
            >
              <Download className="h-3.5 w-3.5 opacity-75" />
              <span>{t.notepadAttachmentDownload}</span>
            </button>

            {!isTrashView && (
              <>
                <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                <button
                  type="button"
                  onClick={() => {
                    const id = attCtx.att.id;
                    setAttCtx(null);
                    handleToggleAttachmentSize(id, 'large');
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                    systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <span>{t.notepadAttachmentViewLarge}</span>
                  {attCtx.att.viewSize !== 'small' && (
                    <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = attCtx.att.id;
                    setAttCtx(null);
                    handleToggleAttachmentSize(id, 'small');
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                    systemDark ? 'hover:bg-white/[0.1]' : 'hover:bg-black/[0.05]'
                  }`}
                >
                  <span>{t.notepadAttachmentViewSmall}</span>
                  {attCtx.att.viewSize === 'small' && (
                    <Check className="h-3.5 w-3.5" style={{ color: accentColor }} />
                  )}
                </button>
                <div className={`my-1 h-px ${systemDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'}`} />
                <button
                  type="button"
                  onClick={() => {
                    const id = attCtx.att.id;
                    setAttCtx(null);
                    handleRemoveAttachment(id);
                  }}
                  className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] cursor-pointer ${
                    systemDark
                      ? 'text-[#ff453a] hover:bg-[#ff453a]/16'
                      : 'text-[#ff3b30] hover:bg-[#ff3b30]/10'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.notepadAttachmentRemove}</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}

      {previewImage &&
        createPortal(
          <div
            className="fixed inset-0 z-[10100] flex items-center justify-center bg-black/78 p-6 backdrop-blur-sm"
            onMouseDown={() => setPreviewImage(null)}
          >
            <div
              className="relative max-h-[90vh] max-w-[90vw]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <img
                src={previewImage.url}
                alt={previewImage.name}
                className="max-h-[86vh] max-w-[86vw] rounded-[12px] object-contain shadow-2xl"
              />
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="absolute -right-3 -top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#1c1c1e] shadow-lg cursor-pointer"
                aria-label={t.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>,
          document.body
        )}

      <style>{`
        .tabos-notes-editor {
          cursor: text;
        }
        .tabos-notes-editor:empty::before {
          content: attr(data-placeholder);
          color: ${systemDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.28)'};
          pointer-events: none;
        }
        .tabos-notes-editor h1 {
          font-size: 22px;
          font-weight: 700;
          line-height: 1.35;
          letter-spacing: -0.015em;
          margin: 0 0 6px;
        }
        .tabos-notes-editor h2 {
          font-size: 17px;
          font-weight: 600;
          line-height: 1.4;
          margin: 8px 0 4px;
        }
        .tabos-notes-editor h3 {
          font-size: 15px;
          font-weight: 600;
          line-height: 1.45;
          margin: 6px 0 3px;
        }
        .tabos-notes-editor pre {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 13px;
          padding: 8px 10px;
          border-radius: 7px;
          background: ${systemDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'};
          margin: 6px 0;
          white-space: pre-wrap;
        }
        .tabos-notes-editor ul {
          list-style-type: disc;
          padding-left: 22px;
          margin: 4px 0;
        }
        .tabos-notes-editor ul[data-list-style="dashed"] {
          list-style-type: '– ';
        }
        .tabos-notes-editor ol {
          list-style-type: decimal;
          padding-left: 22px;
          margin: 4px 0;
        }
        .tabos-notes-editor [data-checklist-item="true"] {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          margin: 3px 0;
        }
        .tabos-notes-editor [data-checklist-toggle="true"] {
          width: 17px;
          height: 17px;
          min-width: 17px;
          margin-top: 3.5px;
          border-radius: 9999px;
          border: 1.5px solid ${systemDark ? 'rgba(255,255,255,0.42)' : 'rgba(0,0,0,0.28)'};
          background: transparent;
          cursor: pointer;
          position: relative;
          transition: background-color 180ms ease, border-color 180ms ease, transform 160ms cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .tabos-notes-editor [data-checklist-toggle="true"]:hover {
          border-color: ${systemDark ? '#ffd60a' : '#ffb340'};
        }
        .tabos-notes-editor [data-checklist-toggle="true"]:active {
          transform: scale(0.86);
        }
        .tabos-notes-editor [data-checklist-toggle="true"]::after {
          content: '';
          position: absolute;
          left: 4.8px;
          top: 1.8px;
          width: 4.5px;
          height: 8.5px;
          border: solid ${systemDark ? '#1c1c1e' : '#ffffff'};
          border-width: 0 2px 2px 0;
          opacity: 0;
          transform: rotate(42deg) scale(0.2);
          transition: opacity 150ms ease, transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .tabos-notes-editor [data-checklist-item="true"][data-checked="true"] [data-checklist-toggle="true"] {
          border-color: ${systemDark ? '#ffd60a' : '#ffb340'};
          background: ${systemDark ? '#ffd60a' : '#ffcc00'};
        }
        .tabos-notes-editor [data-checklist-item="true"][data-checked="true"] [data-checklist-toggle="true"]::after {
          opacity: 1;
          transform: rotate(42deg) scale(1);
        }
        .tabos-notes-editor [data-checklist-item="true"][data-checked="true"] [data-checklist-text="true"] {
          text-decoration: line-through;
          opacity: 0.48;
        }
        .tabos-notes-editor [data-checklist-text="true"] {
          flex: 1;
          min-width: 0;
          transition: opacity 200ms ease, color 200ms ease;
        }
        .tabos-notes-editor table {
          border-collapse: collapse;
          width: 100%;
          margin: 10px 0;
          table-layout: fixed;
        }
        .tabos-notes-editor td,
        .tabos-notes-editor th {
          border: 1px solid ${systemDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)'};
          padding: 7px 10px;
          min-width: 60px;
          vertical-align: top;
          font-size: 13px;
          transition: background-color 140ms ease;
        }
        .tabos-notes-editor [data-active-cell="true"] {
          background: ${systemDark ? 'rgba(255, 214, 10, 0.14)' : 'rgba(255, 204, 0, 0.2)'};
        }
        .tabos-notes-editor [data-inline-att="true"] {
          display: inline-block;
          vertical-align: bottom;
          margin: 4px 4px 4px 2px;
          border-radius: 10px;
          overflow: hidden;
          border: 1px solid ${systemDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'};
          background: ${systemDark ? 'rgba(255,255,255,0.04)' : '#f2f2f7'};
          cursor: pointer;
          user-select: none;
          max-width: 100%;
        }
        .tabos-notes-editor [data-inline-att="true"][data-att-kind="image"] img {
          display: block;
          width: auto;
          max-width: 100%;
          max-height: 320px;
          object-fit: contain;
        }
        .tabos-notes-editor [data-inline-att="true"][data-att-kind="image"][data-att-view="small"] img {
          max-height: 120px;
          max-width: 200px;
        }
        .tabos-notes-editor [data-inline-att="true"][data-att-kind="file"] {
          padding: 8px 12px;
          font-size: 12.5px;
          font-weight: 500;
        }
      `}</style>
    </main>
  );
};
