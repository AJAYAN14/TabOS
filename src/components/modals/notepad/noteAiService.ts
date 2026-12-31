import { getLangOption, isZhLang, type SupportedLang } from '../../../i18n/types';
import type { AiSettings } from '../../../types';
import {
  streamChatCompletion,
  type AiChatCompletionResult,
} from '../../../platform/ai';

export type NoteAiPresetAction =
  | 'polish'
  | 'shorten'
  | 'expand'
  | 'fix_typos'
  | 'summarize'
  | 'title'
  | 'checklist'
  | 'table'
  | 'continue'
  | 'to_en'
  | 'to_zh'
  | 'custom';

function buildNoteAiSystemPrompt(
  action: NoteAiPresetAction,
  lang: SupportedLang
): string {
  const defaultLang = getLangOption(lang).promptName;
  const base = [
    `You are a focused writing assistant embedded inside TabOS Notes.`,
    `Default output language: ${defaultLang} (unless the task specifies another language).`,
    `Return ONLY the requested note content — no greetings, no explanations, no meta commentary, and no outer triple-backtick code fences.`,
    `When structure helps, use clean Markdown subset only: # / ## / ### headings, - bullet lists, 1. numbered lists, - [ ] checklists, | tables |, **bold**, *italic*.`,
    `Do NOT use emoji unless the source text explicitly relies on them.`,
  ];

  const taskMap: Record<NoteAiPresetAction, string> = {
    polish:
      'Polish the wording for clarity, flow, and tone while preserving all facts, structure, and meaning.',
    shorten:
      'Tighten and condense the text to keep only essential information without losing key facts.',
    expand:
      'Expand and enrich the text with helpful concrete detail and smooth structure while staying faithful to the original intent.',
    fix_typos:
      'Fix spelling, grammar, typos, and punctuation only. Keep phrasing and structure as close to the original as possible.',
    summarize:
      'Summarize the note into a concise bulleted list of key takeaways and decisions.',
    title:
      'Suggest one concise, clear title (plain text, single line, no quotes, no leading #).',
    checklist:
      'Convert the content into actionable Markdown checklist items using `- [ ] item` format (preserve already completed items as `- [x] item`).',
    table:
      'Organize the structured information into a clean Markdown table with clear headers.',
    continue:
      'Continue writing naturally from the end of the text, matching its language, tone, and format. Output only the continuation.',
    to_en: 'Translate the text accurately and naturally into English.',
    to_zh: 'Translate the text accurately and naturally into Simplified Chinese.',
    custom: 'Follow the user instruction precisely on the provided note text.',
  };

  return [...base, `Task: ${taskMap[action]}`].join('\n');
}

export async function runNoteAiStream(params: {
  ai?: Partial<AiSettings>;
  action: NoteAiPresetAction;
  sourceText: string;
  customPrompt?: string;
  lang: SupportedLang;
  signal?: AbortSignal;
  onDelta?: (delta: string, full: string) => void;
}): Promise<AiChatCompletionResult> {
  const systemContent = buildNoteAiSystemPrompt(params.action, params.lang);
  const parts: string[] = [];
  if (params.action === 'custom' && params.customPrompt?.trim()) {
    parts.push(`Instruction:\n${params.customPrompt.trim()}`);
  }
  if (params.sourceText.trim()) {
    parts.push(`Note text:\n${params.sourceText.trim()}`);
  } else if (params.customPrompt?.trim()) {
    parts.push('Write directly based on the instruction above.');
  }

  return streamChatCompletion({
    ai: params.ai,
    messages: [
      { role: 'system', content: systemContent },
      { role: 'user', content: parts.join('\n\n') },
    ],
    temperature: params.action === 'fix_typos' || params.action === 'to_en' || params.action === 'to_zh' ? 0.2 : 0.6,
    signal: params.signal,
    onDelta: params.onDelta,
  });
}

export function buildNoteExtractPrompt(
  noteTitle: string,
  noteText: string,
  lang: SupportedLang
): string {
  const snippet = noteText.trim().slice(0, 6000);
  if (!isZhLang(lang)) {
    return [
      `Analyze the following note ("${noteTitle}") and extract actionable items as confirmation cards:`,
      `- Tasks / checklist items → add_todo`,
      `- Events with explicit date/time → add_calendar_event`,
      `- Recurring routines → add_habit`,
      `Ignore already completed items unless relevant.`,
      '',
      snippet,
    ].join('\n');
  }
  return [
    `请分析以下备忘录「${noteTitle}」，提取其中的可执行事项并直接生成待确认操作卡片：`,
    `- 具体任务或未完成清单项 → add_todo`,
    `- 有明确日期/时间的活动或会议 → add_calendar_event`,
    `- 长期重复打卡目标 → add_habit`,
    `已完成项请忽略。`,
    '',
    snippet,
  ].join('\n');
}
