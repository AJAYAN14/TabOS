import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Briefcase,
  Calendar,
  CalendarClock,
  Flag,
  GraduationCap,
  Heart,
  Home,
  Inbox,
  List,
  Plus,
  Repeat,
  ShoppingCart,
  Sparkles,
  Star,
} from 'lucide-react';
import type {
  TodoItem,
  TodoListIcon,
  TodoRepeat,
  TodoSmartView,
  TodoWidgetData,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  getWidgetSurfaceStyle,
  MAC_ROUNDED_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';
import {
  filterTodos,
  formatDueBadge,
  getLocalDateKey,
  getPriorityMarker,
  resolveItemListId,
  resolveTodoFilter,
  SMART_VIEW_META,
} from '../../engine/todo';
import { dispatchOpenAiAssistant } from '../../engine/calendarCommands';

interface TodoWidgetProps {
  data: TodoWidgetData;
  widthCells: number;
  heightCells: number;
  preview?: boolean;
  onOpenModal: () => void;
}

const COMPLETE_DELAY_MS = 1600;

export const TodoListGlyph: React.FC<{ icon: TodoListIcon; className?: string }> = ({
  icon,
  className = 'h-4 w-4',
}) => {
  switch (icon) {
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'home':
      return <Home className={className} />;
    case 'graduation':
      return <GraduationCap className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'cart':
      return <ShoppingCart className={className} />;
    case 'star':
      return <Star className={className} />;
    case 'bookmark':
      return <Bookmark className={className} />;
    case 'list':
    default:
      return <List className={className} />;
  }
};

export const TodoSmartGlyph: React.FC<{
  smartView: TodoSmartView;
  className?: string;
}> = ({ smartView, className = 'h-4 w-4' }) => {
  switch (smartView) {
    case 'today':
      return <Calendar className={className} />;
    case 'scheduled':
      return <CalendarClock className={className} />;
    case 'flagged':
      return <Flag className={className} />;
    case 'all':
    default:
      return <Inbox className={className} />;
  }
};

const PREVIEW_SAMPLE_ITEMS_ZH: TodoItem[] = [
  {
    id: 'preview-1',
    title: '确认项目季度排期',
    dueDate: getLocalDateKey(),
    dueTime: '14:30',
    priority: 'high',
    dateAdded: 1,
  },
  { id: 'preview-2', title: '整理会议纪要并同步', flagged: true, dateAdded: 2 },
  { id: 'preview-3', title: '购买咖啡豆与燕麦奶', dateAdded: 3 },
  { id: 'preview-4', title: '晚间阅读 30 分钟', repeat: 'daily', dueDate: getLocalDateKey(), dateAdded: 4 },
];

const PREVIEW_SAMPLE_ITEMS_EN: TodoItem[] = [
  {
    id: 'preview-1',
    title: 'Review Q4 roadmap',
    dueDate: getLocalDateKey(),
    dueTime: '14:30',
    priority: 'high',
    dateAdded: 1,
  },
  { id: 'preview-2', title: 'Send meeting summary', flagged: true, dateAdded: 2 },
  { id: 'preview-3', title: 'Pick up coffee beans', dateAdded: 3 },
  { id: 'preview-4', title: 'Read 30 minutes', repeat: 'daily', dueDate: getLocalDateKey(), dateAdded: 4 },
];

export const TodoWidget: React.FC<TodoWidgetProps> = ({
  data,
  widthCells,
  heightCells,
  preview = false,
  onOpenModal,
}) => {
  const todos = useAppStore((s) => s.todos);
  const todoLists = useAppStore((s) => s.todoLists);
  const lang = useAppStore((s) => s.settings.lang);
  const editMode = useAppStore((s) => s.editMode);
  const addTodo = useAppStore((s) => s.addTodo);
  const completeTodo = useAppStore((s) => s.completeTodo);
  const surface = useWidgetSurface();
  const t = useT();

  const [completingIds, setCompletingIds] = useState<string[]>([]);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickText, setQuickText] = useState('');
  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const pendingTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const flushPending = () => {
      if (pendingTimersRef.current.size === 0) return;
      const ids = Array.from(pendingTimersRef.current.keys());
      for (const timerId of pendingTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      pendingTimersRef.current.clear();
      for (const id of ids) {
        useAppStore.getState().completeTodo(id);
      }
    };

    window.addEventListener('beforeunload', flushPending);
    return () => {
      window.removeEventListener('beforeunload', flushPending);
      flushPending();
    };
  }, []);

  useEffect(() => {
    if (!quickOpen) return;
    const id = window.setTimeout(() => quickInputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [quickOpen]);

  const isDark = surface.isDark;

  const filter = useMemo(() => resolveTodoFilter(data, todoLists), [data, todoLists]);
  const todayKey = getLocalDateKey();

  const matchedTodos = useMemo(
    () => filterTodos(todos, filter, todoLists, todayKey, { excludeSubtasks: true }),
    [todos, filter, todoLists, todayKey]
  );

  const displayItems = useMemo(() => {
    if (preview && matchedTodos.length === 0) {
      return lang === 'zh-CN' ? PREVIEW_SAMPLE_ITEMS_ZH : PREVIEW_SAMPLE_ITEMS_EN;
    }
    return matchedTodos;
  }, [preview, matchedTodos, lang]);

  const accentColor = useMemo(() => {
    if (filter.mode === 'list') {
      if (isDark && filter.list.color.toLowerCase() === '#007aff') {
        return '#0a84ff';
      }
      return filter.list.color;
    }
    return isDark
      ? SMART_VIEW_META[filter.smartView].darkColor
      : SMART_VIEW_META[filter.smartView].color;
  }, [filter, isDark]);

  const titleText = useMemo(() => {
    if (filter.mode === 'list') return filter.list.name;
    switch (filter.smartView) {
      case 'today':
        return t.todoSmartToday;
      case 'scheduled':
        return t.todoSmartScheduled;
      case 'flagged':
        return t.todoSmartFlagged;
      case 'all':
      default:
        return t.todoSmartAll;
    }
  }, [filter, t]);

  const getRepeatText = (repeat?: TodoRepeat): string => {
    switch (repeat) {
      case 'daily':
        return t.todoRepeatDaily;
      case 'weekdays':
        return t.todoRepeatWeekdays;
      case 'weekly':
        return t.todoRepeatWeekly;
      case 'monthly':
        return t.todoRepeatMonthly;
      case 'yearly':
        return t.todoRepeatYearly;
      default:
        return '';
    }
  };

  const totalCount =
    preview && matchedTodos.length === 0 ? displayItems.length : matchedTodos.length;

  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x1 = widthCells >= 2 && heightCells === 1;

  const handleToggleComplete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (preview || editMode) return;

    const existingTimer = pendingTimersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      pendingTimersRef.current.delete(id);
      setCompletingIds((prev) => prev.filter((item) => item !== id));
      return;
    }

    setCompletingIds((prev) => [...prev, id]);
    const timerId = window.setTimeout(() => {
      pendingTimersRef.current.delete(id);
      completeTodo(id);
      setCompletingIds((prev) => prev.filter((item) => item !== id));
    }, COMPLETE_DELAY_MS);
    pendingTimersRef.current.set(id, timerId);
  };

  const dispatchQuickAiParse = () => {
    const trimmed = quickText.trim();
    if (!trimmed || preview || editMode) return;
    const scopeHint =
      filter.mode === 'list'
        ? `清单「${filter.list.name}」（listId=${filter.list.id}）`
        : `智能视图「${titleText}」`;
    dispatchOpenAiAssistant(
      `请解析并帮我新建提醒事项（默认归属${scopeHint}，今天是 ${todayKey}）：\n${trimmed}`,
      false
    );
    setQuickText('');
    setQuickOpen(false);
  };

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = quickText.trim();
    if (!trimmed || preview || editMode) return;
    if (filter.mode === 'list') {
      addTodo(trimmed, '', { listId: filter.list.id });
    } else if (filter.smartView === 'today' || filter.smartView === 'scheduled') {
      addTodo(trimmed, '', { dueDate: todayKey });
    } else if (filter.smartView === 'flagged') {
      addTodo(trimmed, '', { flagged: true });
    } else {
      addTodo(trimmed, '');
    }
    setQuickText('');
    setQuickOpen(false);
  };

  const resolveCircleColor = (item: TodoItem): string => {
    if (filter.mode === 'list') return accentColor;
    const lid = resolveItemListId(item, todoLists);
    return todoLists.find((l) => l.id === lid)?.color ?? accentColor;
  };

  const cardSurfaceClass = isDark ? 'text-white' : 'text-[#1c1c1e]';

  const cardInlineStyle: React.CSSProperties = {
    ...getWidgetSurfaceStyle(surface),
    fontFamily: MAC_ROUNDED_FONT,
    containerType: 'size',
  };

  const dividerClass = isDark ? 'border-white/[0.1]' : 'border-black/[0.08]';

  const mutedTextClass = isDark ? 'text-white/50' : 'text-[#6e6e73]';

  const itemTextClass = isDark ? 'text-white/92' : 'text-[#1c1c1e]';

  const countTextColor = isDark ? '#ffffff' : '#111113';

  const ringBorderClass = isDark
    ? 'border-white/35 hover:border-white/65'
    : 'border-[#c7c7cc] hover:border-[#8e8e93]';

  const renderBadgeIcon = (badgeSizeClass: string, iconSizeClass: string) => (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full text-white ${badgeSizeClass}`}
      style={{
        backgroundColor: accentColor,
      }}
    >
      {filter.mode === 'list' ? (
        filter.list.icon === 'list' ? (
          <svg
            viewBox="0 0 24 24"
            className={iconSizeClass}
            fill="currentColor"
            aria-hidden="true"
          >
            <circle cx="4.5" cy="6" r="1.9" />
            <rect x="8.5" y="4.75" width="12.5" height="2.5" rx="1.25" />
            <circle cx="4.5" cy="12" r="1.9" />
            <rect x="8.5" y="10.75" width="12.5" height="2.5" rx="1.25" />
            <circle cx="4.5" cy="18" r="1.9" />
            <rect x="8.5" y="16.75" width="12.5" height="2.5" rx="1.25" />
          </svg>
        ) : (
          <TodoListGlyph icon={filter.list.icon} className={iconSizeClass} />
        )
      ) : (
        <TodoSmartGlyph smartView={filter.smartView} className={iconSizeClass} />
      )}
    </div>
  );

  const renderCheckCircle = (
    item: TodoItem,
    circleClass: string,
    hitAreaPadding = false
  ) => {
    const done = completingIds.includes(item.id);
    const circleColor = resolveCircleColor(item);
    return (
      <button
        type="button"
        onClick={(e) => handleToggleComplete(e, item.id)}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={done ? t.todoRestore : t.todoMarkDone}
        className={`flex shrink-0 items-center justify-center rounded-full transition-transform cursor-pointer ${
          hitAreaPadding ? 'p-[2cqh] -m-[2cqh]' : ''
        }`}
      >
        <span
          className={`flex items-center justify-center rounded-full border-[1.5px] p-[2px] transition-all duration-150 ${circleClass} ${
            done ? '' : ringBorderClass
          }`}
          style={done ? { borderColor: circleColor } : undefined}
        >
          {done && (
            <span
              className="h-full w-full rounded-full"
              style={{ backgroundColor: circleColor }}
            />
          )}
        </span>
      </button>
    );
  };

  if (is1x1) {
    return (
      <div
        onClick={() => {
          if (!preview) onOpenModal();
        }}
        className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={cardInlineStyle}
      >
        <div className="flex h-full w-full flex-col px-[9.5cqh] py-[8.8cqh]">
          <div className="flex items-start justify-between gap-[4cqh] shrink-0">
            <span
              className="truncate pt-[0.6cqh] text-[11.2cqh] font-bold leading-tight"
              style={{ color: accentColor }}
            >
              {titleText}
            </span>
            <span
              className="shrink-0 text-[18.8cqh] font-bold leading-[0.9] tabular-nums tracking-tight"
              style={{ color: countTextColor }}
            >
              {totalCount}
            </span>
          </div>

          <div className="mt-[3.4cqh] flex-1 min-h-0 overflow-hidden space-y-[3.2cqh]">
            {displayItems.length === 0 ? (
              <div className={`text-[9.6cqh] leading-snug ${mutedTextClass}`}>
                {t.todoEmpty}
              </div>
            ) : (
              displayItems.slice(0, 2).map((item) => {
                const done = completingIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-[4.5cqh] border-t pt-[3.2cqh] first:border-t-0 first:pt-0 ${dividerClass}`}
                  >
                    {renderCheckCircle(item, 'h-[9.5cqh] w-[9.5cqh]', true)}
                    <div className="min-w-0 flex-1 flex items-center gap-[3cqh]">
                      {item.icon && (
                        <span
                          className={`flex h-[11cqh] w-[11cqh] shrink-0 items-center justify-center rounded-full text-white ${
                            done ? 'opacity-50' : ''
                          }`}
                          style={{ backgroundColor: item.color || accentColor }}
                        >
                          <TodoListGlyph
                            icon={item.icon}
                            className="h-[6.4cqh] w-[6.4cqh]"
                          />
                        </span>
                      )}
                      <span
                        className={`truncate text-[8.8cqh] leading-tight transition-opacity ${itemTextClass} ${
                          done ? 'opacity-50' : ''
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  if (is2x1) {
    return (
      <div
        onClick={() => {
          if (!preview) onOpenModal();
        }}
        className={`h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={cardInlineStyle}
      >
        <div className="relative flex h-full w-full items-stretch px-[9.2cqh] py-[8.6cqh] gap-[7cqh]">
          <div className="flex w-[28%] shrink-0 flex-col justify-between">
            <div className="flex items-center">
              {renderBadgeIcon('h-[24.5cqh] w-[24.5cqh]', 'h-[13.5cqh] w-[13.5cqh]')}
            </div>
            <div className="min-w-0">
              <div
                className="text-[24.5cqh] font-bold leading-[0.92] tabular-nums tracking-tight"
                style={{ color: countTextColor }}
              >
                {totalCount}
              </div>
              <div
                className="mt-[2.4cqh] truncate text-[11.2cqh] font-bold leading-tight"
                style={{ color: accentColor }}
              >
                {titleText}
              </div>
            </div>
          </div>

          {displayItems.length === 0 ? (
            <div
              className={`pointer-events-none absolute inset-0 flex items-center justify-center text-[10.8cqh] leading-snug ${mutedTextClass}`}
            >
              {t.todoEmpty}
            </div>
          ) : (
            <div className="flex flex-1 min-w-0 flex-col justify-center">
              <div className="space-y-[4.5cqh] overflow-hidden">
                {displayItems.slice(0, 3).map((item, idx) => {
                  const done = completingIds.includes(item.id);
                  const priorityStr = getPriorityMarker(item.priority);
                  const dueInfo = formatDueBadge(item.dueDate, item.dueTime, lang);
                  const hasRepeat = Boolean(item.repeat && item.repeat !== 'none');
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center gap-[5.2cqh] ${
                        idx > 0 ? `border-t pt-[4.5cqh] ${dividerClass}` : ''
                      }`}
                    >
                      {renderCheckCircle(item, 'h-[10.5cqh] w-[10.5cqh]')}
                      <div className="min-w-0 flex-1 flex items-center gap-[3cqh]">
                        {item.icon && (
                          <span
                            className={`flex h-[11cqh] w-[11cqh] shrink-0 items-center justify-center rounded-full text-white ${
                              done ? 'opacity-50' : ''
                            }`}
                            style={{ backgroundColor: item.color || accentColor }}
                          >
                            <TodoListGlyph
                              icon={item.icon}
                              className="h-[6.4cqh] w-[6.4cqh]"
                            />
                          </span>
                        )}
                        {priorityStr && (
                          <span
                            className="shrink-0 text-[8.2cqh] font-bold"
                            style={{ color: accentColor }}
                          >
                            {priorityStr}
                          </span>
                        )}
                        <span
                          className={`truncate text-[9.2cqh] font-medium transition-opacity ${itemTextClass} ${
                            done ? 'opacity-50' : ''
                          }`}
                        >
                          {item.title}
                        </span>
                      </div>
                      {item.flagged && (
                        <Flag className="h-[7.5cqh] w-[7.5cqh] shrink-0 fill-[#ff9500] text-[#ff9500]" />
                      )}
                      {hasRepeat && (
                        <Repeat className={`h-[7.2cqh] w-[7.2cqh] shrink-0 ${mutedTextClass}`} />
                      )}
                      {dueInfo && (
                        <span
                          className={`shrink-0 text-[7.5cqh] tabular-nums ${
                            dueInfo.overdue ? 'text-[#ff3b30] font-medium' : mutedTextClass
                          }`}
                        >
                          {dueInfo.label}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => {
        if (!preview) onOpenModal();
      }}
      className={`group h-full w-full ${MAC_WIDGET_RADIUS_CLASS} cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
      style={cardInlineStyle}
    >
      <div className="flex h-full w-full flex-col px-[6.5cqh] py-[5.8cqh]">
        <div
          className={`flex items-center justify-between gap-[3.5cqh] border-b pb-[4.2cqh] shrink-0 ${dividerClass}`}
        >
          <div className="min-w-0">
            <div
              className="text-[12.8cqh] font-bold leading-[0.94] tabular-nums tracking-tight"
              style={{ color: countTextColor }}
            >
              {totalCount}
            </div>
            <div
              className="mt-[1.8cqh] truncate text-[5.4cqh] font-bold leading-tight"
              style={{ color: accentColor }}
            >
              {titleText}
            </div>
          </div>

          <div className="flex items-center gap-[2.4cqh] shrink-0">
            {!preview && !editMode && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setQuickOpen((v) => !v);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label={t.todoNewReminder}
                className={`flex h-[8.5cqh] w-[8.5cqh] items-center justify-center rounded-full transition-opacity duration-150 cursor-pointer ${
                  quickOpen
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto'
                } ${
                  isDark
                    ? 'bg-white/10 text-white/85 hover:bg-white/18'
                    : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09]'
                }`}
              >
                <Plus className="h-[4.8cqh] w-[4.8cqh] stroke-[2.3]" />
              </button>
            )}
            {renderBadgeIcon('h-[12.6cqh] w-[12.6cqh]', 'h-[7cqh] w-[7cqh]')}
          </div>
        </div>

        {quickOpen && !preview && !editMode && (
          <form
            onSubmit={handleQuickSubmit}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className={`flex items-center gap-[3.2cqh] border-b py-[2.8cqh] shrink-0 ${dividerClass}`}
          >
            <span
              className={`flex h-[5.2cqh] w-[5.2cqh] shrink-0 rounded-full border-[1.5px] ${ringBorderClass}`}
            />
            <input
              ref={quickInputRef}
              type="text"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              onBlur={() => {
                if (!quickText.trim()) setQuickOpen(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault();
                  e.stopPropagation();
                  dispatchQuickAiParse();
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  setQuickOpen(false);
                  setQuickText('');
                }
              }}
              placeholder={t.todoNewReminder}
              className={`min-w-0 flex-1 bg-transparent text-[4.5cqh] outline-none ${itemTextClass} ${
                isDark
                  ? 'placeholder:text-white/45'
                  : 'placeholder:text-[#8e8e93]'
              }`}
            />
            {quickText.trim() && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatchQuickAiParse();
                }}
                title={t.todoAiParseInline}
                aria-label={t.todoAiParseInline}
                className={`flex h-[6.2cqh] w-[6.2cqh] shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
                  isDark
                    ? 'bg-[#0a84ff]/20 text-[#66b2ff] hover:bg-[#0a84ff]/30'
                    : 'bg-[#007aff]/12 text-[#007aff] hover:bg-[#007aff]/20'
                }`}
              >
                <Sparkles className="h-[3.4cqh] w-[3.4cqh]" />
              </button>
            )}
          </form>
        )}

        <div className="flex-1 min-h-0 overflow-hidden">
          {displayItems.length === 0 ? (
            <div className={`flex h-full items-center justify-center text-[5.1cqh] ${mutedTextClass}`}>
              {t.todoEmpty}
            </div>
          ) : (
            <div className="pt-[2.8cqh] space-y-[2.6cqh]">
              {displayItems.slice(0, quickOpen ? 4 : 5).map((item, idx) => {
                const done = completingIds.includes(item.id);
                const priorityStr = getPriorityMarker(item.priority);
                const dueInfo = formatDueBadge(item.dueDate, item.dueTime, lang);
                const repeatLabel = getRepeatText(item.repeat);
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-[3.2cqh] ${
                      idx > 0 ? `border-t pt-[2.6cqh] ${dividerClass}` : ''
                    }`}
                  >
                    <div className="pt-[0.5cqh]">
                      {renderCheckCircle(item, 'h-[5.2cqh] w-[5.2cqh]')}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-[1.8cqh]">
                        {item.icon && (
                          <span
                            className={`flex h-[5.8cqh] w-[5.8cqh] shrink-0 items-center justify-center rounded-full text-white ${
                              done ? 'opacity-50' : ''
                            }`}
                            style={{ backgroundColor: item.color || accentColor }}
                          >
                            <TodoListGlyph
                              icon={item.icon}
                              className="h-[3.4cqh] w-[3.4cqh]"
                            />
                          </span>
                        )}
                        {priorityStr && (
                          <span
                            className="shrink-0 text-[4.1cqh] font-bold"
                            style={{ color: accentColor }}
                          >
                            {priorityStr}
                          </span>
                        )}
                        <span
                          className={`truncate text-[4.6cqh] font-medium leading-snug transition-opacity ${itemTextClass} ${
                            done ? 'opacity-50' : ''
                          }`}
                        >
                          {item.title}
                        </span>
                      </div>
                      {(item.text?.trim() || dueInfo || repeatLabel || item.flagged) && (
                        <div className="mt-[0.6cqh] flex items-center gap-[2.2cqh] text-[3.8cqh]">
                          {dueInfo && (
                            <span
                              className={`shrink-0 tabular-nums ${
                                dueInfo.overdue ? 'text-[#ff3b30] font-medium' : mutedTextClass
                              }`}
                            >
                              {dueInfo.label}
                            </span>
                          )}
                          {repeatLabel && (
                            <span className={`inline-flex shrink-0 items-center gap-[0.8cqh] ${mutedTextClass}`}>
                              <Repeat className="h-[3.3cqh] w-[3.3cqh]" />
                              <span>{repeatLabel}</span>
                            </span>
                          )}
                          {item.flagged && (
                            <Flag className="h-[3.6cqh] w-[3.6cqh] shrink-0 fill-[#ff9500] text-[#ff9500]" />
                          )}
                          {item.text?.trim() && (
                            <span className={`truncate ${mutedTextClass}`}>{item.text}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
