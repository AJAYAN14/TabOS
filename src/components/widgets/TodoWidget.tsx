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
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  getMacWidgetSurfaceStyle,
  MAC_ROUNDED_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';
import {
  filterTodos,
  formatDueBadge,
  getLocalDateKey,
  getPriorityMarker,
  resolveItemListId,
  resolveTodoAppearance,
  resolveTodoFilter,
  SMART_VIEW_META,
} from '../../engine/todo';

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
  const systemDark = useSystemDark();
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

  const rawAppearance = resolveTodoAppearance(data);
  const surface = resolveMacSurface(rawAppearance, systemDark, false);
  const isGlass = surface === 'glass';
  const isDark = surface === 'dark';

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
    if (filter.mode === 'list') return filter.list.color;
    return isDark || isGlass
      ? SMART_VIEW_META[filter.smartView].darkColor
      : SMART_VIEW_META[filter.smartView].color;
  }, [filter, isDark, isGlass]);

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

  const cardSurfaceClass = isGlass || isDark ? 'text-white' : 'text-[#1c1c1e]';

  const cardInlineStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_ROUNDED_FONT,
  };

  const dividerClass = isGlass
    ? 'border-white/14'
    : isDark
    ? 'border-white/[0.08]'
    : 'border-black/[0.07]';

  const mutedTextClass = isGlass
    ? 'text-white/65'
    : isDark
    ? 'text-white/48'
    : 'text-[#8e8e93]';

  const itemTextClass = isGlass
    ? 'text-white/95'
    : isDark
    ? 'text-white/92'
    : 'text-[#1c1c1e]';

  const ringBorderClass = isGlass
    ? 'border-white/50 hover:border-white'
    : isDark
    ? 'border-white/30 hover:border-white/60'
    : 'border-[#c7c7cc] hover:border-[#8e8e93]';

  const renderBadgeIcon = (badgeSizeClass: string, iconSizeClass: string) => (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full text-white shadow-xs ${badgeSizeClass}`}
      style={{
        backgroundColor: isGlass ? 'rgba(255,255,255,0.18)' : accentColor,
        border: isGlass ? `1px solid ${accentColor}` : undefined,
      }}
    >
      {filter.mode === 'list' ? (
        <TodoListGlyph icon={filter.list.icon} className={iconSizeClass} />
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
          hitAreaPadding ? 'p-[0.35vmin] -m-[0.35vmin]' : ''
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
        className={`flex h-full w-full flex-col justify-between ${MAC_WIDGET_RADIUS_CLASS} p-[1.7vmin] cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={cardInlineStyle}
      >
        <div className="flex items-start justify-between gap-1">
          {renderBadgeIcon('h-[3.3vmin] w-[3.3vmin]', 'h-[1.75vmin] w-[1.75vmin]')}
          <span
            className="text-[2.6vmin] font-bold leading-none tabular-nums tracking-tight"
            style={{ color: isGlass ? '#ffffff' : isDark ? '#ffffff' : '#1c1c1e' }}
          >
            {totalCount}
          </span>
        </div>

        <div
          className="mt-[0.4vmin] truncate text-[1.45vmin] font-bold leading-tight"
          style={{ color: isGlass ? '#ffffff' : accentColor }}
        >
          {titleText}
        </div>

        <div className="mt-[0.5vmin] flex-1 space-y-[0.45vmin] overflow-hidden">
          {displayItems.length === 0 ? (
            <div className={`pt-[0.6vmin] text-[1.15vmin] ${mutedTextClass}`}>
              {t.todoEmpty}
            </div>
          ) : (
            displayItems.slice(0, 2).map((item) => {
              const done = completingIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className={`flex items-center gap-[0.7vmin] border-t pt-[0.45vmin] first:border-t-0 first:pt-0 ${dividerClass}`}
                >
                  {renderCheckCircle(item, 'h-[1.45vmin] w-[1.45vmin]', true)}
                  <span
                    className={`truncate text-[1.18vmin] leading-tight transition-opacity ${itemTextClass} ${
                      done ? 'opacity-50' : ''
                    }`}
                  >
                    {item.title}
                  </span>
                </div>
              );
            })
          )}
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
        className={`flex h-full w-full items-stretch ${MAC_WIDGET_RADIUS_CLASS} p-[1.8vmin] gap-[1.8vmin] cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
        style={cardInlineStyle}
      >
        <div className="flex w-[32%] shrink-0 flex-col justify-between py-[0.2vmin]">
          <div className="flex items-center justify-between gap-1">
            {renderBadgeIcon('h-[3.6vmin] w-[3.6vmin]', 'h-[1.9vmin] w-[1.9vmin]')}
          </div>
          <div>
            <div
              className="text-[2.9vmin] font-bold leading-none tabular-nums tracking-tight"
              style={{ color: isGlass ? '#ffffff' : isDark ? '#ffffff' : '#1c1c1e' }}
            >
              {totalCount}
            </div>
            <div
              className="mt-[0.35vmin] truncate text-[1.45vmin] font-bold leading-tight"
              style={{ color: isGlass ? '#ffffff' : accentColor }}
            >
              {titleText}
            </div>
          </div>
        </div>

        <div className={`flex flex-1 min-w-0 flex-col justify-center border-l pl-[1.6vmin] ${dividerClass}`}>
          {displayItems.length === 0 ? (
            <div className={`text-[1.35vmin] ${mutedTextClass}`}>{t.todoEmpty}</div>
          ) : (
            <div className="space-y-[0.7vmin] overflow-hidden">
              {displayItems.slice(0, 3).map((item, idx) => {
                const done = completingIds.includes(item.id);
                const priorityStr = getPriorityMarker(item.priority);
                const dueInfo = formatDueBadge(item.dueDate, item.dueTime, lang);
                const hasRepeat = Boolean(item.repeat && item.repeat !== 'none');
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-[0.9vmin] ${
                      idx > 0 ? `border-t pt-[0.65vmin] ${dividerClass}` : ''
                    }`}
                  >
                    {renderCheckCircle(item, 'h-[1.65vmin] w-[1.65vmin]')}
                    <div className="min-w-0 flex-1 flex items-center gap-[0.5vmin]">
                      {priorityStr && (
                        <span
                          className="shrink-0 text-[1.15vmin] font-bold"
                          style={{ color: accentColor }}
                        >
                          {priorityStr}
                        </span>
                      )}
                      <span
                        className={`truncate text-[1.32vmin] font-medium transition-opacity ${itemTextClass} ${
                          done ? 'opacity-50' : ''
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                    {item.flagged && (
                      <Flag className="h-[1.2vmin] w-[1.2vmin] shrink-0 fill-[#ff9500] text-[#ff9500]" />
                    )}
                    {hasRepeat && (
                      <Repeat className={`h-[1.1vmin] w-[1.1vmin] shrink-0 ${mutedTextClass}`} />
                    )}
                    {dueInfo && (
                      <span
                        className={`shrink-0 text-[1.05vmin] tabular-nums ${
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
      className={`flex h-full w-full flex-col ${MAC_WIDGET_RADIUS_CLASS} p-[2.1vmin] cursor-pointer select-none overflow-hidden ${cardSurfaceClass}`}
      style={cardInlineStyle}
    >
      <div className="mb-[1.2vmin] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-[1vmin] min-w-0">
          {renderBadgeIcon('h-[3.4vmin] w-[3.4vmin]', 'h-[1.8vmin] w-[1.8vmin]')}
          <span
            className="truncate text-[1.9vmin] font-bold tracking-tight"
            style={{ color: isGlass ? '#ffffff' : accentColor }}
          >
            {titleText}
          </span>
        </div>

        <div className="flex items-center gap-[0.9vmin] shrink-0">
          <span
            className="text-[2.3vmin] font-bold leading-none tabular-nums"
            style={{ color: isGlass ? '#ffffff' : isDark ? '#ffffff' : '#1c1c1e' }}
          >
            {totalCount}
          </span>
          {!preview && !editMode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setQuickOpen((v) => !v);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={t.todoNewReminder}
              className={`flex h-[2.8vmin] w-[2.8vmin] items-center justify-center rounded-full transition cursor-pointer ${
                isGlass
                  ? 'bg-white/15 text-white hover:bg-white/25'
                  : isDark
                  ? 'bg-white/10 text-white/85 hover:bg-white/18'
                  : 'bg-black/[0.05] text-[#1c1c1e] hover:bg-black/[0.09]'
              }`}
            >
              <Plus className="h-[1.6vmin] w-[1.6vmin] stroke-[2.3]" />
            </button>
          )}
        </div>
      </div>

      {quickOpen && !preview && !editMode && (
        <form
          onSubmit={handleQuickSubmit}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className={`mb-[0.85vmin] flex items-center gap-[1.1vmin] border-b pb-[0.75vmin] shrink-0 ${dividerClass}`}
        >
          <span
            className={`flex h-[1.85vmin] w-[1.85vmin] shrink-0 rounded-full border-[1.5px] ${ringBorderClass}`}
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
              if (e.key === 'Escape') {
                e.stopPropagation();
                setQuickOpen(false);
                setQuickText('');
              }
            }}
            placeholder={t.todoNewReminder}
            className={`min-w-0 flex-1 bg-transparent text-[1.4vmin] outline-none ${itemTextClass} ${
              isGlass
                ? 'placeholder:text-white/60'
                : isDark
                ? 'placeholder:text-white/45'
                : 'placeholder:text-[#8e8e93]'
            }`}
          />
        </form>
      )}

      <div className="flex-1 min-h-0 overflow-hidden space-y-[0.85vmin]">
        {displayItems.length === 0 ? (
          <div className={`flex h-full items-center justify-center text-[1.4vmin] ${mutedTextClass}`}>
            {t.todoEmpty}
          </div>
        ) : (
          displayItems.slice(0, quickOpen ? 4 : 5).map((item, idx) => {
            const done = completingIds.includes(item.id);
            const priorityStr = getPriorityMarker(item.priority);
            const dueInfo = formatDueBadge(item.dueDate, item.dueTime, lang);
            const repeatLabel = getRepeatText(item.repeat);
            return (
              <div
                key={item.id}
                className={`flex items-start gap-[1.1vmin] ${
                  idx > 0 ? `border-t pt-[0.85vmin] ${dividerClass}` : ''
                }`}
              >
                <div className="pt-[0.2vmin]">
                  {renderCheckCircle(item, 'h-[1.85vmin] w-[1.85vmin]')}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-[0.5vmin]">
                    {priorityStr && (
                      <span
                        className="shrink-0 text-[1.25vmin] font-bold"
                        style={{ color: accentColor }}
                      >
                        {priorityStr}
                      </span>
                    )}
                    <span
                      className={`truncate text-[1.42vmin] font-medium leading-snug transition-opacity ${itemTextClass} ${
                        done ? 'opacity-50' : ''
                      }`}
                    >
                      {item.title}
                    </span>
                  </div>
                  {(item.text?.trim() || dueInfo || repeatLabel || item.flagged) && (
                    <div className="mt-[0.15vmin] flex items-center gap-[0.7vmin] text-[1.12vmin]">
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
                        <span className={`inline-flex shrink-0 items-center gap-[0.25vmin] ${mutedTextClass}`}>
                          <Repeat className="h-[1vmin] w-[1vmin]" />
                          <span>{repeatLabel}</span>
                        </span>
                      )}
                      {item.flagged && (
                        <Flag className="h-[1.1vmin] w-[1.1vmin] shrink-0 fill-[#ff9500] text-[#ff9500]" />
                      )}
                      {item.text?.trim() && (
                        <span className={`truncate ${mutedTextClass}`}>{item.text}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
