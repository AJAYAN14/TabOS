import type {
  TodoAppearance,
  TodoItem,
  TodoList,
  TodoListIcon,
  TodoPriority,
  TodoSmartView,
  TodoWidgetData,
} from '../types';

export const DEFAULT_TODO_LIST_ID = 'reminders-default';

export const APPLE_REMINDERS_COLORS: { id: string; hex: string }[] = [
  { id: 'blue', hex: '#007aff' },
  { id: 'red', hex: '#ff3b30' },
  { id: 'orange', hex: '#ff9500' },
  { id: 'yellow', hex: '#ffcc00' },
  { id: 'green', hex: '#34c759' },
  { id: 'purple', hex: '#af52de' },
  { id: 'pink', hex: '#ff2d55' },
  { id: 'gray', hex: '#8e8e93' },
];

export const TODO_LIST_ICONS: TodoListIcon[] = [
  'list',
  'briefcase',
  'home',
  'graduation',
  'heart',
  'cart',
  'star',
  'bookmark',
];

export const SMART_VIEW_META: Record<
  TodoSmartView,
  { color: string; darkColor: string }
> = {
  today: { color: '#007aff', darkColor: '#0a84ff' },
  scheduled: { color: '#ff3b30', darkColor: '#ff453a' },
  all: { color: '#5e5e62', darkColor: '#8e8e93' },
  flagged: { color: '#ff9500', darkColor: '#ff9f0a' },
};

export function createDefaultTodoLists(lang: 'zh-CN' | 'en' = 'zh-CN'): TodoList[] {
  return [
    {
      id: DEFAULT_TODO_LIST_ID,
      name: lang === 'en' ? 'Reminders' : '提醒事项',
      color: '#007aff',
      icon: 'list',
      createdAt: 0,
    },
  ];
}

export function normalizeTodoLists(
  raw: unknown,
  lang: 'zh-CN' | 'en' = 'zh-CN'
): TodoList[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createDefaultTodoLists(lang);
  }
  const valid = raw.filter(
    (it): it is TodoList =>
      Boolean(it) &&
      typeof it === 'object' &&
      typeof (it as TodoList).id === 'string' &&
      typeof (it as TodoList).name === 'string'
  );
  if (valid.length === 0) {
    return createDefaultTodoLists(lang);
  }
  return valid.map((it) => ({
    id: it.id,
    name: it.name.trim() || (lang === 'en' ? 'Reminders' : '提醒事项'),
    color: typeof it.color === 'string' && it.color ? it.color : '#007aff',
    icon: TODO_LIST_ICONS.includes(it.icon) ? it.icon : 'list',
    createdAt: typeof it.createdAt === 'number' ? it.createdAt : 0,
  }));
}

export function resolveTodoAppearance(data?: TodoWidgetData | null): TodoAppearance {
  if (
    data?.appearance === 'auto' ||
    data?.appearance === 'light' ||
    data?.appearance === 'dark' ||
    data?.appearance === 'glass'
  ) {
    return data.appearance;
  }
  if (data?.name === 'glass') {
    return 'glass';
  }
  return 'light';
}

export type ResolvedTodoFilter =
  | { mode: 'smart'; smartView: TodoSmartView }
  | { mode: 'list'; list: TodoList };

export function resolveTodoFilter(
  data: TodoWidgetData | null | undefined,
  lists: TodoList[]
): ResolvedTodoFilter {
  if (data?.filterMode === 'list' && data.listId) {
    const matched = lists.find((l) => l.id === data.listId);
    if (matched) {
      return { mode: 'list', list: matched };
    }
  }
  const smartView: TodoSmartView =
    data?.smartView === 'today' ||
    data?.smartView === 'scheduled' ||
    data?.smartView === 'all' ||
    data?.smartView === 'flagged'
      ? data.smartView
      : 'all';
  return { mode: 'smart', smartView };
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOffsetDateKey(daysOffset: number, base: Date = new Date()): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + daysOffset);
  return getLocalDateKey(d);
}

export function resolveItemListId(item: TodoItem, lists: TodoList[]): string {
  if (item.listId && lists.some((l) => l.id === item.listId)) {
    return item.listId;
  }
  return lists[0]?.id ?? DEFAULT_TODO_LIST_ID;
}

export function isTodoDueTodayOrOverdue(
  item: TodoItem,
  todayKey: string = getLocalDateKey()
): boolean {
  if (!item.dueDate) return false;
  return item.dueDate <= todayKey;
}

export function isTodoOverdue(
  item: TodoItem,
  now: Date = new Date()
): boolean {
  if (!item.dueDate) return false;
  const todayKey = getLocalDateKey(now);
  if (item.dueDate < todayKey) return true;
  if (item.dueDate === todayKey && item.dueTime) {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return item.dueTime < `${hh}:${mm}`;
  }
  return false;
}

export function filterTodos(
  todos: TodoItem[],
  filter: ResolvedTodoFilter,
  lists: TodoList[],
  todayKey: string = getLocalDateKey()
): TodoItem[] {
  if (filter.mode === 'list') {
    const targetId = filter.list.id;
    return todos.filter((item) => resolveItemListId(item, lists) === targetId);
  }
  switch (filter.smartView) {
    case 'today':
      return todos.filter((item) => isTodoDueTodayOrOverdue(item, todayKey));
    case 'scheduled':
      return todos
        .filter((item) => Boolean(item.dueDate))
        .slice()
        .sort((a, b) => {
          const da = `${a.dueDate ?? ''}${a.dueTime ? `T${a.dueTime}` : 'T99:99'}`;
          const db = `${b.dueDate ?? ''}${b.dueTime ? `T${b.dueTime}` : 'T99:99'}`;
          return da.localeCompare(db);
        });
    case 'flagged':
      return todos.filter((item) => Boolean(item.flagged));
    case 'all':
    default:
      return todos;
  }
}

export function computeTodoCounts(
  todos: TodoItem[],
  lists: TodoList[],
  todayKey: string = getLocalDateKey()
): {
  smart: Record<TodoSmartView, number>;
  byList: Record<string, number>;
} {
  const smart: Record<TodoSmartView, number> = {
    today: 0,
    scheduled: 0,
    all: todos.length,
    flagged: 0,
  };
  const byList: Record<string, number> = {};
  for (const l of lists) {
    byList[l.id] = 0;
  }

  for (const item of todos) {
    if (isTodoDueTodayOrOverdue(item, todayKey)) smart.today += 1;
    if (item.dueDate) smart.scheduled += 1;
    if (item.flagged) smart.flagged += 1;
    const lid = resolveItemListId(item, lists);
    byList[lid] = (byList[lid] ?? 0) + 1;
  }

  return { smart, byList };
}

export function formatDueBadge(
  dueDate: string | undefined,
  dueTime: string | undefined,
  lang: 'zh-CN' | 'en',
  now: Date = new Date()
): { label: string; overdue: boolean } | null {
  if (!dueDate) return null;
  const todayKey = getLocalDateKey(now);
  const tomorrowKey = getOffsetDateKey(1, now);
  const yesterdayKey = getOffsetDateKey(-1, now);

  let datePart = dueDate;
  if (dueDate === todayKey) {
    datePart = lang === 'zh-CN' ? '今天' : 'Today';
  } else if (dueDate === tomorrowKey) {
    datePart = lang === 'zh-CN' ? '明天' : 'Tomorrow';
  } else if (dueDate === yesterdayKey) {
    datePart = lang === 'zh-CN' ? '昨天' : 'Yesterday';
  } else {
    const [y, m, d] = dueDate.split('-').map(Number);
    if (y && m && d) {
      if (y === now.getFullYear()) {
        datePart = lang === 'zh-CN' ? `${m}月${d}日` : `${m}/${d}`;
      } else {
        datePart = lang === 'zh-CN' ? `${y}/${m}/${d}` : `${m}/${d}/${y}`;
      }
    }
  }

  const label = dueTime ? `${datePart} ${dueTime}` : datePart;
  return { label, overdue: isTodoOverdue({ id: '', title: '', dateAdded: 0, dueDate, dueTime }, now) };
}

export function getPriorityMarker(priority?: TodoPriority): string {
  switch (priority) {
    case 'high':
      return '!!!';
    case 'medium':
      return '!!';
    case 'low':
      return '!';
    default:
      return '';
  }
}
