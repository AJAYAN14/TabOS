import type {
  TodoItem,
  TodoList,
  TodoListIcon,
  TodoPriority,
  TodoRepeat,
  TodoSmartView,
  TodoWidgetData,
} from '../types';
import { getIntlLocale, isZhLang, type SupportedLang } from '../i18n/types';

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

const TODO_ICON_KEYWORDS: Array<{ icon: TodoListIcon; pattern: RegExp }> = [
  {
    icon: 'cart',
    pattern: /买|购买|采购|超市|购物|快递|外卖|咖啡|奶茶|食材|零食|水果|菜|下单|网购|淘宝|京东|超市|shop|buy|grocery|groceries|order|coffee|cart/i,
  },
  {
    icon: 'briefcase',
    pattern: /会议|开会|周报|日报|月报|汇报|方案|合同|项目|需求|上线|评审|发版|文档|邮件|客户|面试|报销|加班|工作|同事|排期|复盘|meeting|report|project|work|client|email|deploy|review|office|deadline/i,
  },
  {
    icon: 'graduation',
    pattern: /学习|课程|作业|考试|复习|背单词|阅读|看书|读书|论文|笔记|刷题|英语|考研|练琴|教程|study|exam|homework|read|book|course|learn|review|class|lecture/i,
  },
  {
    icon: 'heart',
    pattern: /锻炼|健身|跑步|游泳|瑜伽|体检|看病|医院|吃药|喝水|早睡|健康|运动|牙医|疫苗|散步|拉伸|workout|gym|run|exercise|doctor|hospital|medicine|health|water|sleep|dental/i,
  },
  {
    icon: 'home',
    pattern: /打扫|清洁|洗衣|晾衣|拖地|倒垃圾|做饭|水电|房租|物业|修|装修|家里|家人|父母|喂猫|遛狗|浇花|clean|laundry|cook|rent|bill|utility|repair|home|house|family|pet/i,
  },
  {
    icon: 'bookmark',
    pattern: /收藏|查看|回看|链接|网页|文章|视频|收藏夹|资料|参考|bookmark|article|video|link|reference|check\s+out/i,
  },
  {
    icon: 'star',
    pattern: /重要|关键|生日|纪念日|礼物|旅行|机票|酒店|预约|important|birthday|anniversary|gift|travel|flight|hotel|book\s+a/i,
  },
];

export function inferTodoIcon(title: string, text = ''): TodoListIcon | undefined {
  const combined = `${title} ${text}`.trim();
  if (!combined) return undefined;
  for (const rule of TODO_ICON_KEYWORDS) {
    if (rule.pattern.test(combined)) {
      return rule.icon;
    }
  }
  return undefined;
}

const TODO_ICON_DEFAULT_COLOR: Record<TodoListIcon, string> = {
  briefcase: '#ff9500',
  cart: '#34c759',
  home: '#007aff',
  graduation: '#af52de',
  heart: '#ff2d55',
  star: '#ffcc00',
  bookmark: '#007aff',
  list: '#8e8e93',
};

export function inferTodoColor(icon?: TodoListIcon): string | undefined {
  if (!icon) return undefined;
  return TODO_ICON_DEFAULT_COLOR[icon];
}

export const SMART_VIEW_META: Record<
  TodoSmartView,
  { color: string; darkColor: string }
> = {
  today: { color: '#007aff', darkColor: '#0a84ff' },
  scheduled: { color: '#ff3b30', darkColor: '#ff453a' },
  all: { color: '#5e5e62', darkColor: '#8e8e93' },
  flagged: { color: '#ff9500', darkColor: '#ff9f0a' },
};

export function createDefaultTodoLists(lang: SupportedLang = 'zh-CN'): TodoList[] {
  return [
    {
      id: DEFAULT_TODO_LIST_ID,
      name: isZhLang(lang) ? '提醒事项' : 'Reminders',
      color: '#007aff',
      icon: 'list',
      createdAt: 0,
    },
  ];
}

export function normalizeTodoLists(
  raw: unknown,
  lang: SupportedLang = 'zh-CN'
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
    name: it.name.trim() || (isZhLang(lang) ? '提醒事项' : 'Reminders'),
    color: typeof it.color === 'string' && it.color ? it.color : '#007aff',
    icon: TODO_LIST_ICONS.includes(it.icon) ? it.icon : 'list',
    createdAt: typeof it.createdAt === 'number' ? it.createdAt : 0,
  }));
}

export type ResolvedTodoFilter =
  | { mode: 'smart'; smartView: TodoSmartView }
  | { mode: 'list'; list: TodoList };

export function resolveTodoFilter(
  data: TodoWidgetData | null | undefined,
  lists: TodoList[]
): ResolvedTodoFilter {
  const defaultList = lists.find((l) => l.id === DEFAULT_TODO_LIST_ID) ?? lists[0];

  if (data?.filterMode === 'list') {
    if (data.listId) {
      const matched = lists.find((l) => l.id === data.listId);
      if (matched) {
        return { mode: 'list', list: matched };
      }
    }
    if (defaultList) {
      return { mode: 'list', list: defaultList };
    }
  }

  if (
    data?.filterMode === 'smart' ||
    data?.smartView === 'today' ||
    data?.smartView === 'scheduled' ||
    data?.smartView === 'all' ||
    data?.smartView === 'flagged'
  ) {
    const smartView: TodoSmartView =
      data?.smartView === 'today' ||
      data?.smartView === 'scheduled' ||
      data?.smartView === 'all' ||
      data?.smartView === 'flagged'
        ? data.smartView
        : 'all';
    return { mode: 'smart', smartView };
  }

  if (defaultList) {
    return { mode: 'list', list: defaultList };
  }
  return { mode: 'smart', smartView: 'all' };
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

export function getNextWeekendDateKey(base: Date = new Date()): string {
  const day = base.getDay();
  const daysUntilSat = (6 - day + 7) % 7 || 7;
  return getOffsetDateKey(daysUntilSat, base);
}

export function getNextWeekMondayDateKey(base: Date = new Date()): string {
  const day = base.getDay();
  const daysUntilMon = (1 - day + 7) % 7 || 7;
  return getOffsetDateKey(daysUntilMon, base);
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const isLeap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return isLeap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

export function parseDateKey(
  dateKey: string
): { year: number; month: number; day: number } | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!parts) return null;
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month)
  ) {
    return null;
  }
  return { year, month, day };
}

function formatDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * 按锚定日推进月份，避免月末日期（如 1 月 31 日 -> 2 月 28 日）在后续月份丢失原始日号。
 */
export function addMonthsAnchored(
  year: number,
  month: number,
  anchorDay: number,
  monthsToAdd: number
): { year: number; month: number; day: number } {
  if (month < 1 || month > 12 || monthsToAdd <= 0) {
    return { year, month, day: anchorDay };
  }
  const index = month - 1 + monthsToAdd;
  const nextYear = year + Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  const clampedDay = Math.min(Math.max(1, anchorDay), daysInMonth(nextYear, nextMonth));
  return { year: nextYear, month: nextMonth, day: clampedDay };
}

export function resolveRepeatAnchorDay(
  dueDate: string | undefined,
  repeat: TodoRepeat | undefined,
  existingAnchor?: number
): number | undefined {
  if (!dueDate || (repeat !== 'monthly' && repeat !== 'yearly')) {
    return undefined;
  }
  if (
    typeof existingAnchor === 'number' &&
    Number.isInteger(existingAnchor) &&
    existingAnchor >= 1 &&
    existingAnchor <= 31
  ) {
    return existingAnchor;
  }
  const parsed = parseDateKey(dueDate);
  return parsed ? parsed.day : undefined;
}

export function advanceTodoDueDate(
  dueDate: string,
  repeat: TodoRepeat | undefined,
  anchorDay?: number,
  now: Date = new Date(),
  dueTime?: string
): { dueDate: string; repeatAnchorDay?: number } {
  if (!repeat || repeat === 'none') {
    return { dueDate };
  }
  const todayKey = getLocalDateKey(now);
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const initial = parseDateKey(dueDate) ?? parseDateKey(todayKey)!;
  const resolvedAnchor = resolveRepeatAnchorDay(
    formatDateParts(initial.year, initial.month, initial.day),
    repeat,
    anchorDay
  );

  let curYear = initial.year;
  let curMonth = initial.month;
  let curDay = initial.day;

  for (let step = 0; step < 4000; step++) {
    if (repeat === 'daily') {
      const next = new Date(curYear, curMonth - 1, curDay + 1);
      curYear = next.getFullYear();
      curMonth = next.getMonth() + 1;
      curDay = next.getDate();
    } else if (repeat === 'weekdays') {
      let next = new Date(curYear, curMonth - 1, curDay + 1);
      while (next.getDay() === 0 || next.getDay() === 6) {
        next = new Date(next.getFullYear(), next.getMonth(), next.getDate() + 1);
      }
      curYear = next.getFullYear();
      curMonth = next.getMonth() + 1;
      curDay = next.getDate();
    } else if (repeat === 'weekly') {
      const next = new Date(curYear, curMonth - 1, curDay + 7);
      curYear = next.getFullYear();
      curMonth = next.getMonth() + 1;
      curDay = next.getDate();
    } else if (repeat === 'monthly' || repeat === 'yearly') {
      const anchor = resolvedAnchor ?? curDay;
      const next = addMonthsAnchored(
        curYear,
        curMonth,
        anchor,
        repeat === 'monthly' ? 1 : 12
      );
      curYear = next.year;
      curMonth = next.month;
      curDay = next.day;
    }

    const candidateKey = formatDateParts(curYear, curMonth, curDay);
    if (
      candidateKey > todayKey ||
      (candidateKey === todayKey && Boolean(dueTime) && dueTime! > nowHHMM)
    ) {
      return {
        dueDate: candidateKey,
        repeatAnchorDay: resolvedAnchor,
      };
    }
  }

  return {
    dueDate: formatDateParts(curYear, curMonth, curDay),
    repeatAnchorDay: resolvedAnchor,
  };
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

export function groupTodosWithSubtasks(items: TodoItem[]): TodoItem[] {
  const itemIds = new Set(items.map((it) => it.id));
  const childrenByParent = new Map<string, TodoItem[]>();
  for (const it of items) {
    if (it.parentId && it.parentId !== it.id && itemIds.has(it.parentId)) {
      const group = childrenByParent.get(it.parentId);
      if (group) {
        group.push(it);
      } else {
        childrenByParent.set(it.parentId, [it]);
      }
    }
  }

  const ordered: TodoItem[] = [];
  for (const it of items) {
    if (it.parentId && it.parentId !== it.id && itemIds.has(it.parentId)) {
      continue;
    }
    ordered.push(it);
    const kids = childrenByParent.get(it.id);
    if (kids) {
      ordered.push(...kids);
    }
  }
  return ordered;
}

export interface FilterTodosOptions {
  excludeSubtasks?: boolean;
}

export function filterTodos(
  todos: TodoItem[],
  filter: ResolvedTodoFilter,
  lists: TodoList[],
  todayKey: string = getLocalDateKey(),
  options?: FilterTodosOptions
): TodoItem[] {
  const allActiveIds = new Set(todos.map((t) => t.id));
  const source = options?.excludeSubtasks
    ? todos.filter((t) => !(t.parentId && t.parentId !== t.id && allActiveIds.has(t.parentId)))
    : todos;

  if (filter.mode === 'list') {
    const targetId = filter.list.id;
    const matched = source.filter((item) => resolveItemListId(item, lists) === targetId);
    return options?.excludeSubtasks ? matched : groupTodosWithSubtasks(matched);
  }

  switch (filter.smartView) {
    case 'today':
      return source
        .filter((item) => isTodoDueTodayOrOverdue(item, todayKey))
        .slice()
        .sort((a, b) => {
          const da = `${a.dueDate ?? ''}${a.dueTime ? `T${a.dueTime}` : 'T99:99'}`;
          const db = `${b.dueDate ?? ''}${b.dueTime ? `T${b.dueTime}` : 'T99:99'}`;
          return da.localeCompare(db);
        });
    case 'scheduled':
      return source
        .filter((item) => Boolean(item.dueDate))
        .slice()
        .sort((a, b) => {
          const da = `${a.dueDate ?? ''}${a.dueTime ? `T${a.dueTime}` : 'T99:99'}`;
          const db = `${b.dueDate ?? ''}${b.dueTime ? `T${b.dueTime}` : 'T99:99'}`;
          return da.localeCompare(db);
        });
    case 'flagged': {
      const matched = source.filter((item) => Boolean(item.flagged));
      return options?.excludeSubtasks ? matched : groupTodosWithSubtasks(matched);
    }
    case 'all':
    default:
      return options?.excludeSubtasks ? source : groupTodosWithSubtasks(source);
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
  lang: SupportedLang,
  now: Date = new Date()
): { label: string; overdue: boolean } | null {
  if (!dueDate) return null;
  const todayKey = getLocalDateKey(now);
  const tomorrowKey = getOffsetDateKey(1, now);
  const yesterdayKey = getOffsetDateKey(-1, now);

  let datePart = dueDate;
  if (dueDate === todayKey) {
    datePart = isZhLang(lang) ? '今天' : 'Today';
  } else if (dueDate === tomorrowKey) {
    datePart = isZhLang(lang) ? '明天' : 'Tomorrow';
  } else if (dueDate === yesterdayKey) {
    datePart = isZhLang(lang) ? '昨天' : 'Yesterday';
  } else {
    const [y, m, d] = dueDate.split('-').map(Number);
    if (y && m && d) {
      if (isZhLang(lang)) {
        datePart = y === now.getFullYear() ? `${m}月${d}日` : `${y}/${m}/${d}`;
      } else {
        const dt = new Date(y, m - 1, d);
        datePart = new Intl.DateTimeFormat(getIntlLocale(lang), {
          ...(y === now.getFullYear() ? {} : { year: 'numeric' }),
          month: 'numeric',
          day: 'numeric',
        }).format(dt);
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
