import type { TodoSmartView } from '../types';

export type TodoUiNavTarget =
  | { kind: 'smart'; smartView: TodoSmartView }
  | { kind: 'list'; listId: string }
  | { kind: 'completed' };

export interface TodoUiCommand {
  nav?: TodoUiNavTarget;
  todoId?: string;
  searchQuery?: string;
}

export const TODO_COMMAND_EVENT = 'tabos:todo-command';

let pendingTodoCommand: TodoUiCommand | null = null;

export function dispatchTodoUiCommand(cmd: TodoUiCommand): void {
  if (typeof window === 'undefined') return;
  pendingTodoCommand = cmd;
  window.dispatchEvent(new CustomEvent<TodoUiCommand>(TODO_COMMAND_EVENT, { detail: cmd }));
}

export function consumePendingTodoUiCommand(): TodoUiCommand | null {
  const cmd = pendingTodoCommand;
  pendingTodoCommand = null;
  return cmd;
}
