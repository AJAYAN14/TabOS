import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, ChevronLeft, LayoutGrid, Plus, Search, X } from 'lucide-react';
import { GRID_COLS, GRID_ROWS, resolveGridInsert } from '../../engine/grid';
import { buildSmartRecommendedStack } from '../../engine/smartStackRecommender';
import type { ScreenItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useGridMetrics } from '../../hooks/useGridMetrics';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useT } from '../../i18n';
import { GlassSurface } from '../ui/GlassSurface';
import { replaceScreenItemWithUndo } from '../../utils/undoableDesktop';
import { prefersReducedMotion, sampleAnalyticSpring, smoothstep } from '../../utils/spring';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  WIDGET_VARIANTS,
  resolveWidgetVariantForLang,
  type WidgetKey,
  type WidgetSlideVariant,
} from './add-widget/constants';
import {
  WidgetAppIcon,
  renderWidgetLivePreview,
  resolveWidgetVariantStyleLabel,
} from './add-widget/WidgetCatalogPane';

interface GalleryWidgetMeta {
  key: WidgetKey;
  keywords: string;
}

const GALLERY_WIDGET_LIST: GalleryWidgetMeta[] = [
  { key: 'stack', keywords: 'stack smart group 叠放 智能' },
  { key: 'calendar', keywords: 'calendar date month 日历 日期 农历' },
  { key: 'clock', keywords: 'clock time analog digital flip 时钟 时间 翻页' },
  { key: 'weather', keywords: 'weather sky temperature 天气 气温 降水' },
  { key: 'todo', keywords: 'todo reminder task list 待办 提醒 事项 清单' },
  { key: 'notepad', keywords: 'note notepad memo 备忘录 便签 笔记 备忘' },
  { key: 'countdown', keywords: 'countdown timer pomodoro 倒计时 番茄钟' },
  { key: 'habits', keywords: 'habit checkin streak 习惯 打卡' },
  { key: 'search', keywords: 'search spotlight web 搜索 聚光灯' },
  { key: 'calculator', keywords: 'calculator currency 计算器 汇率' },
  { key: 'rss', keywords: 'rss feed news 订阅 资讯 新闻' },
  { key: 'translate', keywords: 'translate language dict 翻译 译文 英语 中文' },
  { key: 'mail', keywords: 'mail email inbox gmail outlook 邮件 邮箱 收件箱 未读' },
  { key: 'ai', keywords: 'ai assistant chat command 助手 对话 指令 日程 待办 便签 习惯' },
  { key: 'ai-quota', keywords: 'ai quota usage limit claude codex cursor gemini deepseek openrouter kimi minimax 额度 用量 余额 监控 套餐' },
  { key: 'history', keywords: 'history visit 历史 记录' },
  { key: 'bookmarks-folder', keywords: 'bookmark folder 书签 文件夹' },
  { key: 'screen-time', keywords: 'screen time activity 屏幕使用 统计' },
  { key: 'system-monitor', keywords: 'system monitor cpu memory storage battery 系统 监控 性能 内存 处理器 电池 磁盘' },
  { key: 'downloads', keywords: 'download file 下载 文件' },
  { key: 'finance', keywords: 'finance loan student bill repay 财务 贷款 助学贷款 还款 账单 记账' },
];

interface DragState {
  variant: WidgetSlideVariant;
  title: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  targetCell: { x: number; y: number } | null;
  canFitOnActiveScreen: boolean;
  gridRect: DOMRect | null;
}

export interface WidgetReplaceTarget {
  screenId: string;
  itemId: string;
  w: number;
  h: number;
  label: string;
}

interface WidgetGalleryPanelProps {
  open: boolean;
  replaceTarget?: WidgetReplaceTarget | null;
  onClose: () => void;
  onOpenBookmarksModal: () => void;
  onPreviewDropLayout?: (preview: ScreenItem[] | null) => void;
}

function sanitizeVariantData(variant: WidgetSlideVariant) {
  const cleanData = { ...variant.data };
  if (cleanData.type === 'notepad' && 'previewData' in cleanData) {
    delete cleanData.previewData;
  }
  return cleanData;
}

function getPreviewDimensions(w: number, h: number) {
  if (w >= 4 && h >= 4) {
    return { boxW: 164, boxH: 164 };
  }
  if (w >= 4) {
    return { boxW: 214, boxH: 100 };
  }
  return { boxW: 100, boxH: 100 };
}

function pickDistinctSizeVariants(variants: WidgetSlideVariant[]): WidgetSlideVariant[] {
  const seen = new Set<string>();
  const out: WidgetSlideVariant[] = [];
  for (const v of variants) {
    const key = `${v.w}x${v.h}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

function parseTranslateY(transform: string): number {
  if (!transform || transform === 'none' || typeof DOMMatrixReadOnly === 'undefined') {
    return 0;
  }
  try {
    const matrix = new DOMMatrixReadOnly(transform);
    return Number.isFinite(matrix.m42) ? matrix.m42 : 0;
  } catch {
    return 0;
  }
}

export const WidgetGalleryPanel: React.FC<WidgetGalleryPanelProps> = ({
  open,
  replaceTarget = null,
  onClose,
  onOpenBookmarksModal,
  onPreviewDropLayout,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const lang = useAppStore((s) => s.settings.lang);
  const screens = useAppStore((s) => s.screens);
  const activeScreenId = useAppStore((s) => s.activeScreenId);
  const todos = useAppStore((s) => s.todos);
  const habits = useAppStore((s) => s.habits);
  const notes = useAppStore((s) => s.notes);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const mailSettings = useAppStore((s) => s.settings.mail);
  const addItemToActiveScreen = useAppStore((s) => s.addItemToActiveScreen);
  const { cellSize, gap } = useGridMetrics();

  const [rendered, setRendered] = useState(open);
  const [prevOpen, setPrevOpen] = useState(open);
  const [displayReplaceTarget, setDisplayReplaceTarget] = useState<WidgetReplaceTarget | null>(
    replaceTarget
  );
  const replaceTargetKey = replaceTarget
    ? `${replaceTarget.screenId}:${replaceTarget.itemId}:${replaceTarget.w}x${replaceTarget.h}`
    : '';
  const [prevReplaceTargetKey, setPrevReplaceTargetKey] = useState(replaceTargetKey);
  const [focusedWidget, setFocusedWidget] = useState<WidgetKey | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [addedHint, setAddedHint] = useState('');
  const [dragState, setDragState] = useState<DragState | null>(null);

  if (open !== prevOpen || (open && replaceTargetKey !== prevReplaceTargetKey)) {
    setPrevOpen(open);
    if (open) {
      setRendered(true);
      setDisplayReplaceTarget(replaceTarget);
      setPrevReplaceTargetKey(replaceTargetKey);
      setSearchQuery('');
      setFocusedWidget(null);
      setAddedHint('');
    }
  }

  const panelRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<Animation | null>(null);
  const interruptedPoseRef = useRef<{ ty: number; opacity: number } | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const lastPreviewCellKeyRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onPreviewDropRef = useRef(onPreviewDropLayout);
  onPreviewDropRef.current = onPreviewDropLayout;

  const clearPanelMotion = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (animRef.current) {
      animRef.current.cancel();
      animRef.current = null;
    }
  }, []);

  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!rendered || !el) return;

    const interrupted = interruptedPoseRef.current;
    interruptedPoseRef.current = null;

    if (open) {
      const startTy = interrupted ? interrupted.ty : 44;
      void startTy;

      clearPanelMotion();
      el.style.visibility = '';
      el.style.pointerEvents = '';
      el.style.transform = '';
      el.style.opacity = '';
      if (!interrupted && scrollAreaRef.current) {
        scrollAreaRef.current.scrollTop = 0;
      }

      if (prefersReducedMotion()) {
        return;
      }

      const sample = sampleAnalyticSpring(0, 1, 0.4, {
        response: 0.30,
        dampingRatio: 1.0,
        precision: 0.001,
        velocityThreshold: 0.01,
      });
      const keyframes: Keyframe[] = sample.values.map((p) => ({
        transform: `translate3d(0, ${(startTy * (1 - p)).toFixed(2)}px, 0)`,
      }));
      keyframes[keyframes.length - 1] = {
        transform: 'translate3d(0, 0, 0)',
      };
      const anim = el.animate(keyframes, {
        duration: sample.durationMs,
        easing: 'linear',
      });
      animRef.current = anim;
      anim.onfinish = () => {
        if (animRef.current === anim) {
          el.style.transform = '';
          el.style.opacity = '';
          anim.cancel();
          animRef.current = null;
        }
      };
    } else {
      if (prefersReducedMotion()) {
        clearPanelMotion();
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        setRendered(false);
        return;
      }

      const startTy = interrupted ? interrupted.ty : 0;
      const startOpacity = interrupted ? interrupted.opacity : 1;
      const endTy = Math.max(40, startTy + 12);

      clearPanelMotion();
      el.style.pointerEvents = 'none';

      let finished = false;
      const finishClose = () => {
        if (finished) return;
        finished = true;
        if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        el.style.pointerEvents = 'none';
        if (animRef.current) {
          animRef.current.cancel();
          animRef.current = null;
        }
        setRendered(false);
      };

      const sample = sampleAnalyticSpring(0, 1, 0, {
        response: 0.22,
        dampingRatio: 1.0,
        precision: 0.002,
        velocityThreshold: 0.02,
      });
      const keyframes: Keyframe[] = sample.values.map((p) => ({
        opacity: Math.max(0, startOpacity * (1 - smoothstep(0, 0.85, p))),
        transform: `translate3d(0, ${(startTy + (endTy - startTy) * p).toFixed(2)}px, 0)`,
      }));
      keyframes[keyframes.length - 1] = {
        opacity: 0,
        transform: `translate3d(0, ${endTy.toFixed(2)}px, 0)`,
      };
      const anim = el.animate(keyframes, {
        duration: sample.durationMs,
        easing: 'linear',
        fill: 'forwards',
      });
      animRef.current = anim;
      anim.onfinish = finishClose;
      closeTimerRef.current = window.setTimeout(finishClose, sample.durationMs + 60);
    }

    return () => {
      if (animRef.current && panelRef.current) {
        const computed = window.getComputedStyle(panelRef.current);
        const ty = parseTranslateY(computed.transform);
        const op = parseFloat(computed.opacity);
        interruptedPoseRef.current = {
          ty,
          opacity: Number.isFinite(op) ? op : 1,
        };
      } else {
        interruptedPoseRef.current = null;
      }
      clearPanelMotion();
    };
  }, [open, rendered, clearPanelMotion]);

  useEffect(() => {
    if (!open) return;
    const onPointerDownOutside = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (dragRef.current) return;
      const target = e.target as Element | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (
        target.closest('[data-edit-mode-bar="true"]') ||
        target.closest('[data-desktop-context-menu="true"]') ||
        target.closest('[data-widget-context-menu="true"]')
      ) {
        return;
      }
      onCloseRef.current();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key !== 'Escape') return;
      if (dragRef.current) return;
      e.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener('mousedown', onPointerDownOutside, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDownOutside, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      clearPanelMotion();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (lastPreviewCellKeyRef.current !== null) {
        lastPreviewCellKeyRef.current = null;
        onPreviewDropRef.current?.(null);
      }
    };
  }, [clearPanelMotion]);

  const showAddedHint = useCallback(
    (label: string) => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      setAddedHint(`${t.widgetGalleryAddedPrefix}「${label}」`);
      toastTimerRef.current = window.setTimeout(() => setAddedHint(''), 1800);
    },
    [t.widgetGalleryAddedPrefix]
  );

  const widgetTitleMap = useMemo<Record<WidgetKey, string>>(
    () => ({
      calendar: t.calendarWidget,
      clock: t.clockWidget,
      search: t.searchWidget,
      notepad: t.notepadWidget,
      todo: t.todoWidget,
      habits: t.habitsWidget,
      countdown: t.countdownWidget,
      weather: t.weatherWidget,
      calculator: t.calculatorWidget,
      rss: t.rssWidget,
      translate: t.translateWidget,
      mail: t.mailWidget,
      ai: t.aiWidget,
      'ai-quota': t.aiQuotaWidget,
      history: t.historyWidget,
      'bookmarks-folder': t.bookmarksFolderWidget,
      'screen-time': t.screenTimeWidget,
      'system-monitor': t.systemMonitorWidget,
      downloads: t.downloadsWidget,
      finance: t.financeWidget,
      stack: t.stackWidget,
    }),
    [t]
  );

  const compatibleWidgets = useMemo(() => {
    if (!displayReplaceTarget) return GALLERY_WIDGET_LIST;
    return GALLERY_WIDGET_LIST.filter((meta) =>
      WIDGET_VARIANTS[meta.key].some(
        (v) => v.w === displayReplaceTarget.w && v.h === displayReplaceTarget.h
      )
    );
  }, [displayReplaceTarget]);

  const filteredWidgets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return compatibleWidgets.filter((meta) => {
      if (focusedWidget && !q) {
        return meta.key === focusedWidget;
      }
      if (!q) return true;
      const title = widgetTitleMap[meta.key].toLowerCase();
      return title.includes(q) || meta.keywords.toLowerCase().includes(q) || meta.key.includes(q);
    });
  }, [compatibleWidgets, focusedWidget, searchQuery, widgetTitleMap]);

  const computeDropCell = useCallback(
    (clientX: number, clientY: number, w: number, h: number) => {
      const panelEl = panelRef.current;
      if (panelEl) {
        const pRect = panelEl.getBoundingClientRect();
        if (
          clientY >= pRect.top - 6 &&
          clientY <= pRect.bottom + 8 &&
          clientX >= pRect.left &&
          clientX <= pRect.right
        ) {
          return { targetCell: null, gridRect: null };
        }
      }
      const gridEl = document.getElementById(`screen-grid-${activeScreenId}`);
      const step = cellSize + gap;
      if (!gridEl || step <= 0) {
        return { targetCell: null, gridRect: null };
      }
      const gRect = gridEl.getBoundingClientRect();
      if (
        clientX < gRect.left - 36 ||
        clientX > gRect.right + 36 ||
        clientY < gRect.top - 36 ||
        clientY > gRect.bottom + 36
      ) {
        return { targetCell: null, gridRect: null };
      }
      const relX = clientX - gRect.left;
      const relY = clientY - gRect.top;
      const rawX = Math.floor(relX / step - (w - 1) * 0.5 + 0.5);
      const rawY = Math.floor(relY / step - (h - 1) * 0.5 + 0.5);
      const x = Math.max(0, Math.min(rawX, GRID_COLS - w));
      const y = Math.max(0, Math.min(rawY, GRID_ROWS - h));
      return { targetCell: { x, y }, gridRect: gRect };
    },
    [activeScreenId, cellSize, gap]
  );

  const handleCardPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, variant: WidgetSlideVariant, title: string) => {
      if (e.button !== 0 || displayReplaceTarget) return;
      const initial: DragState = {
        variant,
        title,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
        targetCell: null,
        canFitOnActiveScreen: true,
        gridRect: null,
      };
      dragRef.current = initial;

      const clearGridPreview = () => {
        if (lastPreviewCellKeyRef.current !== null) {
          lastPreviewCellKeyRef.current = null;
          onPreviewDropRef.current?.(null);
        }
      };

      const handleMove = (ev: PointerEvent) => {
        const current = dragRef.current;
        if (!current || ev.pointerId !== current.pointerId) return;
        const dist = Math.hypot(ev.clientX - current.startX, ev.clientY - current.startY);
        const nowActive = current.active || dist > 6;
        if (!nowActive) return;

        const { targetCell, gridRect } = computeDropCell(
          ev.clientX,
          ev.clientY,
          current.variant.w,
          current.variant.h
        );

        let canFitOnActiveScreen = current.canFitOnActiveScreen;
        if (targetCell) {
          const cellKey = `${activeScreenId}:${targetCell.x}:${targetCell.y}:${current.variant.w}x${current.variant.h}`;
          if (lastPreviewCellKeyRef.current !== cellKey) {
            lastPreviewCellKeyRef.current = cellKey;
            const activeScreen =
              screens.find((sc) => sc.id === activeScreenId) ?? screens[0];
            const inserted = activeScreen
              ? resolveGridInsert(activeScreen.layout, {
                  id: '__gallery_drop_preview__',
                  position: {
                    x: targetCell.x,
                    y: targetCell.y,
                    w: current.variant.w,
                    h: current.variant.h,
                  },
                  data: sanitizeVariantData(current.variant),
                })
              : null;
            if (inserted) {
              canFitOnActiveScreen = true;
              onPreviewDropRef.current?.(
                inserted.filter((it) => it.id !== '__gallery_drop_preview__')
              );
            } else {
              canFitOnActiveScreen = false;
              onPreviewDropRef.current?.(null);
            }
          }
        } else {
          canFitOnActiveScreen = true;
          clearGridPreview();
        }

        const next: DragState = {
          ...current,
          x: ev.clientX,
          y: ev.clientY,
          active: true,
          targetCell,
          canFitOnActiveScreen,
          gridRect,
        };
        dragRef.current = next;
        setDragState(next);
      };

      const handleUp = (ev: PointerEvent) => {
        const current = dragRef.current;
        if (!current || ev.pointerId !== current.pointerId) return;
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
        dragRef.current = null;
        setDragState(null);
        clearGridPreview();

        if (current.active) {
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 80);
          if (current.targetCell) {
            addItemToActiveScreen(
              sanitizeVariantData(current.variant),
              current.variant.w,
              current.variant.h,
              current.targetCell
            );
            showAddedHint(current.title);
          }
        }
      };

      window.addEventListener('pointermove', handleMove, { passive: true });
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
    },
    [activeScreenId, addItemToActiveScreen, computeDropCell, displayReplaceTarget, screens, showAddedHint]
  );

  const handleCardAdd = useCallback(
    (variant: WidgetSlideVariant, title: string) => {
      if (suppressClickRef.current) return;
      if (displayReplaceTarget) {
        const replaced = replaceScreenItemWithUndo(
          displayReplaceTarget.screenId,
          displayReplaceTarget.itemId,
          sanitizeVariantData(variant)
        );
        if (replaced) {
          onCloseRef.current();
        }
        return;
      }
      addItemToActiveScreen(sanitizeVariantData(variant), variant.w, variant.h);
      showAddedHint(title);
    },
    [addItemToActiveScreen, displayReplaceTarget, showAddedHint]
  );

  if (!rendered) return null;

  const sizeLabel = (w: number, h: number) => {
    if (w >= 4 && h >= 4) return t.widgetSizeBadgeLarge;
    if (w >= 4) return t.widgetSizeBadgeMedium;
    return t.widgetSizeBadgeSmall;
  };

  const sizeRank = (w: number, h: number) => {
    if (w >= 4 && h >= 4) return 2;
    if (w >= 4) return 1;
    return 0;
  };

  const step = cellSize + gap;
  const ghostStyle: React.CSSProperties | null =
    dragState?.active && dragState.targetCell && dragState.gridRect
      ? {
          position: 'fixed',
          left: `${dragState.gridRect.left + dragState.targetCell.x * step}px`,
          top: `${dragState.gridRect.top + dragState.targetCell.y * step}px`,
          width: `${dragState.variant.w * cellSize + (dragState.variant.w - 1) * gap}px`,
          height: `${dragState.variant.h * cellSize + (dragState.variant.h - 1) * gap}px`,
          zIndex: 10900,
        }
      : null;

  const dividerColor = systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]';
  const replaceSizeText = displayReplaceTarget
    ? sizeLabel(displayReplaceTarget.w, displayReplaceTarget.h)
    : '';
  const headingTitle =
    focusedWidget && !searchQuery.trim()
      ? widgetTitleMap[focusedWidget]
      : displayReplaceTarget
      ? t.widgetReplaceTitle.replace('{name}', displayReplaceTarget.label)
      : t.widgetGalleryAll;
  const dialogAriaLabel = displayReplaceTarget
    ? t.widgetReplaceTitle.replace('{name}', displayReplaceTarget.label)
    : t.editWidgetsEllipsis;

  return createPortal(
    <>
      {ghostStyle && dragState && (
        <div
          style={ghostStyle}
          className={`pointer-events-none rounded-[22px] border backdrop-blur-md transition-[left,top,width,height] duration-150 ${
            dragState.canFitOnActiveScreen
              ? 'border-[#007aff]/70 bg-[#007aff]/14'
              : 'border-[#ff9f0a]/75 bg-[#ff9f0a]/14'
          }`}
        />
      )}

      {dragState?.active && (
        <div
          style={{
            position: 'fixed',
            left: `${dragState.x}px`,
            top: `${dragState.y}px`,
            transform: 'translate(-50%, -50%) scale(0.86)',
            width: `${dragState.variant.w * cellSize + (dragState.variant.w - 1) * gap}px`,
            height: `${dragState.variant.h * cellSize + (dragState.variant.h - 1) * gap}px`,
            zIndex: 11200,
          }}
          className="pointer-events-none opacity-92 drop-shadow-[0_18px_36px_rgba(0,0,0,0.32)]"
        >
          {renderWidgetLivePreview(dragState.variant)}
        </div>
      )}

      <div
        className="fixed inset-x-0 bottom-3.5 sm:bottom-4 z-[10400] flex justify-center px-3 pointer-events-none"
        style={{ fontFamily: MAC_SYSTEM_FONT }}
      >
        <GlassSurface
          ref={panelRef}
          role="dialog"
          aria-label={dialogAriaLabel}
          data-widget-gallery-panel="true"
          theme={systemDark ? 'dark' : 'light'}
          radius={26}
          squircle
          blurPx={26}
          saturate={180}
          surfaceBackground={
            systemDark ? 'rgba(30, 30, 34, 0.90)' : 'rgba(244, 244, 247, 0.92)'
          }
          shadow={
            systemDark
              ? '0 24px 64px rgba(0, 0, 0, 0.56)'
              : '0 20px 54px rgba(15, 23, 42, 0.20)'
          }
          borderColor={
            systemDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.10)'
          }
          innerHighlight={
            systemDark
              ? 'inset 0 1px 0 rgba(255, 255, 255, 0.14)'
              : 'inset 0 1px 0 rgba(255, 255, 255, 0.85)'
          }
          clipContent
          contentClassName="flex h-full w-full overflow-hidden"
          className={`w-[min(1000px,95vw)] h-[min(352px,44vh)] min-h-[296px] ${
            open ? 'pointer-events-auto' : 'pointer-events-none'
          } ${systemDark ? 'text-white/92' : 'text-[#1c1c1e]'}`}
        >
            <aside
              className={`hidden sm:flex w-[196px] shrink-0 flex-col border-r p-3 ${dividerColor} ${
                systemDark ? 'bg-black/[0.16]' : 'bg-black/[0.025]'
              }`}
            >
              <div className="relative mb-2.5 shrink-0">
                <Search
                  className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${
                    systemDark ? 'text-white/40' : 'text-black/38'
                  }`}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (e.target.value.trim()) setFocusedWidget(null);
                  }}
                  placeholder={t.widgetGallerySearchPlaceholder}
                  className={`w-full rounded-[8px] pl-8 pr-6 py-1.5 text-[12.5px] outline-none transition-colors ${
                    systemDark
                      ? 'bg-white/[0.08] text-white placeholder:text-white/38 focus:bg-white/[0.12]'
                      : 'bg-black/[0.055] text-[#1c1c1e] placeholder:text-black/38 focus:bg-black/[0.075]'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t.clearFilter}
                    className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex h-4 w-4 items-center justify-center rounded-full cursor-pointer ${
                      systemDark ? 'text-white/50 hover:bg-white/14' : 'text-black/42 hover:bg-black/10'
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <nav className="flex-1 overflow-y-auto space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setFocusedWidget(null);
                    setSearchQuery('');
                    if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
                  }}
                  className={`flex w-full items-center gap-2 rounded-[7px] px-2 h-[29px] text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
                    !focusedWidget && !searchQuery.trim()
                      ? systemDark
                        ? 'bg-white/[0.14] text-white'
                        : 'bg-black/[0.08] text-[#1c1c1e]'
                      : systemDark
                      ? 'text-white/70 hover:bg-white/[0.07]'
                      : 'text-[#3a3a3c] hover:bg-black/[0.045]'
                  }`}
                >
                  <span
                    className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] ${
                      systemDark ? 'bg-white/14 text-white' : 'bg-[#007aff] text-white'
                    }`}
                  >
                    <LayoutGrid className="h-3 w-3" />
                  </span>
                  <span className="truncate">{t.widgetGalleryAll}</span>
                </button>

                <div className={`my-1.5 border-t ${dividerColor}`} />

                {compatibleWidgets.map((meta) => {
                  const active = focusedWidget === meta.key && !searchQuery.trim();
                  return (
                    <button
                      key={meta.key}
                      type="button"
                      onClick={() => {
                        setFocusedWidget(meta.key);
                        setSearchQuery('');
                        if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
                      }}
                      className={`flex w-full items-center gap-2 rounded-[7px] px-2 h-[28px] text-left text-[12.5px] transition-colors cursor-pointer ${
                        active
                          ? systemDark
                            ? 'bg-white/[0.14] text-white font-medium'
                            : 'bg-black/[0.08] text-[#1c1c1e] font-medium'
                          : systemDark
                          ? 'text-white/68 hover:bg-white/[0.06] hover:text-white/90'
                          : 'text-[#48484a] hover:bg-black/[0.04] hover:text-[#1c1c1e]'
                      }`}
                    >
                      <span className="h-[18px] w-[18px] shrink-0 overflow-hidden rounded-[5px] shadow-2xs">
                        <WidgetAppIcon widgetKey={meta.key} lang={lang} compact />
                      </span>
                      <span className="truncate">{widgetTitleMap[meta.key]}</span>
                    </button>
                  );
                })}
              </nav>

              {!displayReplaceTarget && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBookmarksModal();
                  }}
                  className={`mt-2 pt-2 shrink-0 border-t text-left text-[12px] transition-colors cursor-pointer ${dividerColor} ${
                    systemDark
                      ? 'text-white/48 hover:text-white/82'
                      : 'text-[#6c6c70] hover:text-[#1c1c1e]'
                  }`}
                >
                  {t.widgetGalleryOpenBookmarks}
                </button>
              )}
            </aside>

            <section className="flex flex-1 min-w-0 flex-col overflow-hidden">
              <header className="flex items-center justify-between gap-3 px-4 pt-3 pb-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  {focusedWidget && !searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setFocusedWidget(null)}
                      aria-label={t.widgetGalleryAll}
                      className={`-ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors cursor-pointer ${
                        systemDark
                          ? 'text-white/60 hover:bg-white/[0.10] hover:text-white'
                          : 'text-[#6c6c70] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                      }`}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  )}
                  <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] shrink-0">
                    {headingTitle}
                  </h2>
                  {(displayReplaceTarget || addedHint) && (
                    <span
                      className={`hidden sm:inline truncate text-[11.5px] ${
                        systemDark ? 'text-white/48' : 'text-[#8e8e93]'
                      }`}
                    >
                      {displayReplaceTarget
                        ? t.widgetReplaceHint.replace('{size}', replaceSizeText)
                        : addedHint}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="sm:hidden relative w-[140px]">
                    <Search
                      className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 ${
                        systemDark ? 'text-white/40' : 'text-black/38'
                      }`}
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.widgetGallerySearchPlaceholder}
                      className={`w-full rounded-[8px] pl-7 pr-2.5 py-1 text-[12px] outline-none ${
                        systemDark
                          ? 'bg-white/[0.09] text-white placeholder:text-white/40'
                          : 'bg-black/[0.055] text-[#1c1c1e] placeholder:text-black/40'
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className={`shrink-0 rounded-full px-3.5 h-[26px] text-[12px] font-medium text-white active:scale-[0.96] transition-colors cursor-pointer ${
                      systemDark
                        ? 'bg-[#0a84ff] hover:bg-[#409cff]'
                        : 'bg-[#007aff] hover:bg-[#007aff]'
                    }`}
                  >
                    {t.done}
                  </button>
                </div>
              </header>

              <div
                ref={scrollAreaRef}
                className="flex-1 overflow-y-auto px-4 pb-3 pt-1"
              >
                {filteredWidgets.length === 0 ? (
                  <div
                    className={`flex h-full items-center justify-center text-[13px] ${
                      systemDark ? 'text-white/48' : 'text-[#6c6c70]'
                    }`}
                  >
                    {displayReplaceTarget && !searchQuery.trim()
                      ? t.widgetReplaceEmpty.replace('{size}', replaceSizeText)
                      : t.widgetGalleryEmpty}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {([0, 1, 2] as const).map((rank) => {
                      const items = filteredWidgets
                        .flatMap((meta) => {
                          const allVariants = WIDGET_VARIANTS[meta.key]
                            .filter(
                              (v) =>
                                !displayReplaceTarget ||
                                (v.w === displayReplaceTarget.w && v.h === displayReplaceTarget.h)
                            )
                            .map((v) => {
                              const resolved = resolveWidgetVariantForLang(v, lang);
                              if (resolved.data.type !== 'stack') return resolved;
                              return {
                                ...resolved,
                                data: buildSmartRecommendedStack(
                                  resolved.w,
                                  resolved.h,
                                  {
                                    screens,
                                    activeScreenId,
                                    todos,
                                    habits,
                                    notes,
                                    calendarEvents,
                                    mailSettings,
                                  },
                                  resolved.data.items
                                ),
                              };
                            });
                          const isFocusedSingle = Boolean(focusedWidget && !searchQuery.trim());
                          const showAllVariants = Boolean(displayReplaceTarget) || isFocusedSingle;
                          const variants = showAllVariants
                            ? allVariants
                            : pickDistinctSizeVariants(allVariants);
                          const title = widgetTitleMap[meta.key];

                          return variants.map((variant, idx) => ({
                            meta,
                            variant,
                            idx,
                            title,
                            isFocusedSingle,
                            showAllVariants,
                          }));
                        })
                        .filter(({ variant }) => sizeRank(variant.w, variant.h) === rank);

                      if (items.length === 0) return null;

                      return (
                        <div key={rank} className="flex flex-wrap items-end gap-x-3.5 gap-y-4">
                          {items.map(({ meta, variant, idx, title, isFocusedSingle, showAllVariants }) => {
                            const { boxW, boxH } = getPreviewDimensions(variant.w, variant.h);
                            const naturalW =
                              variant.w * cellSize + (variant.w - 1) * gap;
                            const naturalH =
                              variant.h * cellSize + (variant.h - 1) * gap;
                            const scale = Math.min(boxW / naturalW, boxH / naturalH);
                            const variantStyleName = showAllVariants
                              ? resolveWidgetVariantStyleLabel(variant, t)
                              : null;
                            const cardCaption = isFocusedSingle
                              ? variantStyleName || sizeLabel(variant.w, variant.h)
                              : variantStyleName
                              ? `${title} · ${variantStyleName}`
                              : `${title} · ${sizeLabel(variant.w, variant.h)}`;
                            const ariaCaption = variantStyleName
                              ? `${title} · ${variantStyleName} · ${sizeLabel(variant.w, variant.h)}`
                              : `${title} · ${sizeLabel(variant.w, variant.h)}`;

                            return (
                              <div
                                key={`${meta.key}-${variant.w}x${variant.h}-${idx}`}
                                role="button"
                                tabIndex={0}
                                title={ariaCaption}
                                aria-label={ariaCaption}
                                onPointerDown={(e) => handleCardPointerDown(e, variant, title)}
                                onClick={() => handleCardAdd(variant, title)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleCardAdd(variant, title);
                                  }
                                }}
                                className={`group flex flex-col items-center gap-1.5 focus:outline-none active:scale-[0.98] transition-transform select-none ${
                                  displayReplaceTarget
                                    ? 'cursor-pointer'
                                    : 'cursor-grab active:cursor-grabbing'
                                }`}
                              >
                                <div
                                  style={{ width: `${boxW}px`, height: `${boxH}px` }}
                                  className="relative flex items-center justify-center rounded-[18px] transition-transform duration-150 group-hover:-translate-y-0.5"
                                >
                                  <div
                                    style={{
                                      width: `${naturalW}px`,
                                      height: `${naturalH}px`,
                                      transform: `scale(${scale})`,
                                      transformOrigin: 'center center',
                                    }}
                                    className="pointer-events-none shrink-0"
                                  >
                                    {renderWidgetLivePreview(variant)}
                                  </div>
                                  <span
                                    aria-hidden="true"
                                    className={`pointer-events-none absolute -left-1.5 -top-1.5 z-20 flex h-[22px] w-[22px] items-center justify-center rounded-full text-white shadow-[0_3px_8px_rgba(0,0,0,0.26)] ring-1 ring-white/40 opacity-0 scale-75 transition-all duration-150 group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100 ${
                                      displayReplaceTarget
                                        ? systemDark
                                          ? 'bg-[#0a84ff]'
                                          : 'bg-[#007aff]'
                                        : 'bg-[#34c759]'
                                    }`}
                                  >
                                    {displayReplaceTarget ? (
                                      <ArrowLeftRight className="h-3 w-3 stroke-[2.5]" />
                                    ) : (
                                      <Plus className="h-3.5 w-3.5 stroke-[2.8]" />
                                    )}
                                  </span>
                                </div>
                                <span
                                  style={{ maxWidth: `${boxW}px` }}
                                  className={`truncate text-[11px] font-medium leading-tight ${
                                    systemDark ? 'text-white/58' : 'text-[#6c6c70]'
                                  }`}
                                >
                                  {cardCaption}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
        </GlassSurface>
      </div>
    </>,
    document.body
  );
};
