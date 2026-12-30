export type CalendarUiViewMode = 'day' | 'week' | 'month' | 'year';

export interface CalendarUiCommand {
  viewMode?: CalendarUiViewMode;
  dateKey?: string;
  eventId?: string;
}

export const CALENDAR_COMMAND_EVENT = 'tabos:calendar-command';
export const OPEN_AI_ASSISTANT_EVENT = 'tabos:open-ai-assistant';

export interface OpenAiAssistantDetail {
  prompt: string;
  draftOnly?: boolean;
}

let pendingCalendarCommand: CalendarUiCommand | null = null;

export function dispatchCalendarUiCommand(cmd: CalendarUiCommand): void {
  if (typeof window === 'undefined') return;
  pendingCalendarCommand = cmd;
  window.dispatchEvent(new CustomEvent<CalendarUiCommand>(CALENDAR_COMMAND_EVENT, { detail: cmd }));
}

export function consumePendingCalendarUiCommand(): CalendarUiCommand | null {
  const cmd = pendingCalendarCommand;
  pendingCalendarCommand = null;
  return cmd;
}

export function dispatchOpenAiAssistant(prompt: string, draftOnly = false): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<OpenAiAssistantDetail>(OPEN_AI_ASSISTANT_EVENT, {
      detail: { prompt, draftOnly },
    })
  );
}
