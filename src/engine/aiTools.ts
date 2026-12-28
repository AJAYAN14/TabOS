export type {
  AiActionStatus,
  AiActionUndoData,
  AddCalendarEventPayload,
  AddTodoPayload,
  CompleteTodoPayload,
  AddNotePayload,
  AddHabitPayload,
  CheckinHabitPayload,
  UncompleteTodoPayload,
  UncheckinHabitPayload,
  DeleteTodoPayload,
  DeleteHabitPayload,
  DeleteNotePayload,
  DeleteCalendarEventPayload,
  CountdownWidgetRef,
  AddCountdownPayload,
  UpdateCountdownPayload,
  DeleteCountdownPayload,
  AiBookmarkTarget,
  AddBookmarkPayload,
  DeleteBookmarkPayload,
  CreateBookmarkFolderItem,
  CreateBookmarkFolderPayload,
  AddWeatherCityPayload,
  RemoveWeatherCityPayload,
  ReplyEmailPayload,
  TrashEmailPayload,
  MailAccountsSummary,
  RssWidgetRef,
  BookmarkSummary,
  LibraryEntrySummary,
  ScreenTimeDomainSummary,
  ScreenTimeSummary,
  AiRssUpdateEvent,
  AiProposedAction,
  AiWorkspaceSnapshot,
  AiWeatherUpdateEvent,
  AiProactiveSignalCategory,
  AiProactiveSignal,
  BuildProactiveSignalsOptions,
  AiQueryIntentKind,
  BuildAssistantContextSnapshotOptions,
  AssistantTurnResult,
} from './ai-tools/types';

export {
  READ_ONLY_TOOL_NAMES,
  MUTATING_TOOL_NAMES,
  AI_ASSISTANT_TOOLS,
  buildAssistantStaticSystemPrompt,
} from './ai-tools/toolSchemas';

export {
  isDeleteProposedAction,
  formatDateOffset,
  stripEmojiFromText,
  matchPresetBookmarkMeta,
  resolvePresetBookmarkIconSrc,
} from './ai-tools/shared';

export {
  collectWeatherWidgets,
  collectCountdownWidgets,
  collectRssWidgets,
  collectBookmarkSummaries,
  collectLibrarySummaries,
  readScreenTimeSummary,
} from './ai-tools/collectors';

export { buildWeatherCareHints } from './ai-tools/weatherHelpers';

export { buildProactiveContextSignals } from './ai-tools/proactiveSignals';

export {
  extractFallbackActionsFromText,
  parseToolCallToProposedAction,
} from './ai-tools/actionParser';

export {
  classifyUserQueryIntent,
  isWorkspaceRelevantQuery,
  buildAssistantContextSnapshot,
  buildAssistantSystemPrompt,
  selectStableHistoryWindow,
} from './ai-tools/contextBuilder';

export {
  executeReadOnlyToolAsync,
  executeReadOnlyTool,
} from './ai-tools/readOnlyTools';

export type { AiActionStoreDeps } from './ai-tools/actionExecutor';
export {
  executeProposedAction,
  revertProposedAction,
} from './ai-tools/actionExecutor';

export { runAiAssistantTurn } from './ai-tools/turnRunner';
