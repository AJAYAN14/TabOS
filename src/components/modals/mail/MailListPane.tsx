import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCheck,
  Mail,
  MailOpen,
  PanelLeft,
  RefreshCw,
  RotateCcw,
  Search,
  SquarePen,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { MailFilterMode, MailMessageSummary } from '../../../types';
import type { MailFolder } from '../../../platform/mail/types';
import { useT } from '../../../i18n';
import { ContextMenu, type ContextMenuEntry } from '../../ui/ContextMenu';
import { MacSegmentedControl } from '../../ui/Modal';
import {
  getSenderAvatarColor,
  getSenderInitial,
  makeMailItemKey,
} from './mailModalTypes';

interface MailListPaneProps {
  isDark: boolean;
  fullscreen: boolean;
  sidebarOpen: boolean;
  folder: MailFolder;
  folderTitle: string;
  filterMode: MailFilterMode;
  searchQuery: string;
  messages: MailMessageSummary[];
  activeKey: string | null;
  starredKeys: ReadonlySet<string>;
  loading: boolean;
  batchBusy: boolean;
  syncWarning: string | null;
  selectMode: boolean;
  selectedKeys: ReadonlySet<string>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onToggleSidebar: () => void;
  onComposeNew: () => void;
  onSearchChange: (q: string) => void;
  onFilterModeChange: (mode: MailFilterMode) => void;
  onRefresh: () => void;
  onToggleSelectMode: () => void;
  onToggleSelectItem: (key: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onSelectMessage: (msg: MailMessageSummary) => void;
  onReplyMessage: (msg: MailMessageSummary, replyAll?: boolean) => void;
  onForwardMessage: (msg: MailMessageSummary) => void;
  onToggleStarMessage: (msg: MailMessageSummary) => void;
  onMarkMessagesRead: (items: MailMessageSummary[], read: boolean) => void;
  onArchiveMessages: (items: MailMessageSummary[]) => void;
  onTrashMessages: (items: MailMessageSummary[]) => void;
  onRestoreMessages: (items: MailMessageSummary[]) => void;
}

function formatListTimestamp(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  const date = new Date(timestamp);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  if (sameYear) {
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

export const MailListPane: React.FC<MailListPaneProps> = ({
  isDark,
  fullscreen,
  sidebarOpen,
  folder,
  folderTitle,
  filterMode,
  searchQuery,
  messages,
  activeKey,
  starredKeys,
  loading,
  batchBusy,
  syncWarning,
  selectMode,
  selectedKeys,
  searchInputRef,
  onToggleSidebar,
  onComposeNew,
  onSearchChange,
  onFilterModeChange,
  onRefresh,
  onToggleSelectMode,
  onToggleSelectItem,
  onSelectAll,
  onClearSelection,
  onSelectMessage,
  onReplyMessage,
  onForwardMessage,
  onToggleStarMessage,
  onMarkMessagesRead,
  onArchiveMessages,
  onTrashMessages,
  onRestoreMessages,
}) => {
  const t = useT();
  const [contextState, setContextState] = useState<{
    x: number;
    y: number;
    msg: MailMessageSummary;
  } | null>(null);

  const selectedItems = useMemo(
    () => messages.filter((m) => selectedKeys.has(makeMailItemKey(m.provider, m.id))),
    [messages, selectedKeys]
  );

  const isTrash = folder === 'trash';

  const contextEntries = useMemo<ContextMenuEntry[]>(() => {
    if (!contextState) return [];
    const { msg } = contextState;
    const key = makeMailItemKey(msg.provider, msg.id);
    const isStarred = starredKeys.has(key) || folder === 'starred';
    return [
      {
        key: 'reply',
        label: t.mailAppReply,
        onClick: () => onReplyMessage(msg, false),
      },
      {
        key: 'replyAll',
        label: t.mailAppReplyAll,
        onClick: () => onReplyMessage(msg, true),
      },
      {
        key: 'forward',
        label: t.mailAppForward,
        onClick: () => onForwardMessage(msg),
      },
      { key: 'sep-1', separator: true },
      {
        key: 'toggleRead',
        label: msg.unread ? t.mailAppMarkRead : t.mailAppMarkUnread,
        onClick: () => onMarkMessagesRead([msg], msg.unread),
      },
      {
        key: 'toggleStar',
        label: isStarred ? t.mailAppUnstar : t.mailAppStar,
        onClick: () => onToggleStarMessage(msg),
      },
      ...(folder === 'inbox'
        ? [
            {
              key: 'archive',
              label: t.mailAppArchive,
              onClick: () => onArchiveMessages([msg]),
            },
          ]
        : []),
      ...(msg.webUrl
        ? [
            {
              key: 'openWeb',
              label: t.mailAppOpenInWeb,
              onClick: () => window.open(msg.webUrl, '_blank', 'noopener,noreferrer'),
            },
          ]
        : []),
      { key: 'sep-2', separator: true },
      isTrash
        ? {
            key: 'restore',
            label: t.mailAppRestoreFromTrash,
            onClick: () => onRestoreMessages([msg]),
          }
        : {
            key: 'trash',
            label: t.mailAppMoveToTrash,
            danger: true,
            onClick: () => onTrashMessages([msg]),
          },
    ];
  }, [
    contextState,
    folder,
    isTrash,
    onArchiveMessages,
    onForwardMessage,
    onMarkMessagesRead,
    onReplyMessage,
    onRestoreMessages,
    onToggleStarMessage,
    onTrashMessages,
    starredKeys,
    t,
  ]);

  const iconBtnClass = `relative flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors cursor-pointer disabled:opacity-45 ${
    isDark
      ? 'text-white/68 hover:bg-white/[0.10] hover:text-white'
      : 'text-[#6c6c70] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
  }`;

  return (
    <div
      className={`flex h-full shrink-0 flex-col border-r ${
        fullscreen ? 'w-[348px]' : 'w-[306px]'
      } ${
        isDark
          ? 'border-white/[0.08] bg-[#1e1e22]'
          : 'border-black/[0.07] bg-[#fafafa]'
      }`}
    >
      <div
        className={`flex h-[52px] shrink-0 items-center justify-between gap-2 pr-3 ${
          sidebarOpen ? 'pl-3.5' : 'pl-[76px]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label={t.mailAppSidebarToggle}
              title={t.mailAppSidebarToggle}
              className={iconBtnClass}
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}
          <h2 className="truncate text-[14px] font-semibold tracking-tight">{folderTitle}</h2>
          <span
            className={`text-[11.5px] tabular-nums ${
              isDark ? 'text-white/40' : 'text-[#8e8e93]'
            }`}
          >
            {messages.length}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={onComposeNew}
              aria-label={t.mailAppCompose}
              title={`${t.mailAppCompose} (⌘/Ctrl+N)`}
              className={iconBtnClass}
            >
              <SquarePen className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label={t.mailWidgetRefresh}
            title={
              syncWarning
                ? t.mailAppSyncCachedWarning.replace('{msg}', syncWarning)
                : t.mailWidgetRefresh
            }
            className={iconBtnClass}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {syncWarning && !loading && (
              <span
                aria-hidden="true"
                className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#ff9f0a]"
              />
            )}
          </button>
          <button
            type="button"
            onClick={onToggleSelectMode}
            className={`rounded-[7px] px-2 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
              selectMode
                ? isDark
                  ? 'bg-[#0a84ff]/24 text-[#6ab4ff]'
                  : 'bg-[#007aff]/12 text-[#007aff]'
                : isDark
                ? 'text-white/65 hover:bg-white/[0.08] hover:text-white'
                : 'text-[#6c6c70] hover:bg-black/[0.05] hover:text-[#1c1c1e]'
            }`}
          >
            {selectMode ? t.mailAppCancelSelect : t.mailAppSelectMode}
          </button>
        </div>
      </div>

      <div className="shrink-0 space-y-2 px-3 pb-2.5">
        <div className="relative">
          <Search
            className={`pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
              isDark ? 'text-white/38' : 'text-[#8e8e93]'
            }`}
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.mailAppSearchPlaceholder}
            className={`h-8 w-full rounded-[8px] pl-8 pr-7 text-[12.5px] outline-none transition ${
              isDark
                ? 'bg-white/[0.06] text-white/92 placeholder:text-white/36 ring-1 ring-inset ring-white/[0.07] focus:bg-white/[0.09] focus:ring-[#0a84ff]/70'
                : 'bg-black/[0.045] text-[#1c1c1e] placeholder:text-[#8e8e93] ring-1 ring-inset ring-black/[0.05] focus:bg-white focus:ring-[#007aff]/60'
            }`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label={t.close}
              className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 cursor-pointer ${
                isDark ? 'text-white/45 hover:text-white/80' : 'text-[#8e8e93] hover:text-[#1c1c1e]'
              }`}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <MacSegmentedControl<MailFilterMode>
          dark={isDark}
          value={filterMode}
          onChange={onFilterModeChange}
          options={[
            { id: 'all', label: t.mailWidgetTabAll },
            { id: 'unread', label: t.mailWidgetTabUnread },
          ]}
        />
      </div>

      {selectMode && (
        <div
          className={`flex shrink-0 items-center justify-between gap-1.5 border-y px-3 py-1.5 text-[11.5px] ${
            isDark
              ? 'border-white/[0.08] bg-white/[0.03]'
              : 'border-black/[0.06] bg-black/[0.025]'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="font-medium tabular-nums">
              {t.mailAppSelectedCount.replace('{count}', String(selectedItems.length))}
            </span>
            <button
              type="button"
              onClick={
                selectedItems.length === messages.length && messages.length > 0
                  ? onClearSelection
                  : onSelectAll
              }
              className={`font-medium cursor-pointer ${
                isDark ? 'text-[#6ab4ff] hover:underline' : 'text-[#007aff] hover:underline'
              }`}
            >
              {selectedItems.length === messages.length && messages.length > 0
                ? t.mailAppClearSelection
                : t.mailAppSelectAll}
            </button>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={selectedItems.length === 0 || batchBusy}
              onClick={() => onMarkMessagesRead(selectedItems, true)}
              title={t.mailAppMarkRead}
              aria-label={t.mailAppMarkRead}
              className={iconBtnClass}
            >
              <MailOpen className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={selectedItems.length === 0 || batchBusy}
              onClick={() => onMarkMessagesRead(selectedItems, false)}
              title={t.mailAppMarkUnread}
              aria-label={t.mailAppMarkUnread}
              className={iconBtnClass}
            >
              <Mail className="h-3.5 w-3.5" />
            </button>
            {folder === 'inbox' && (
              <button
                type="button"
                disabled={selectedItems.length === 0 || batchBusy}
                onClick={() => onArchiveMessages(selectedItems)}
                title={t.mailAppArchive}
                aria-label={t.mailAppArchive}
                className={iconBtnClass}
              >
                <Archive className="h-3.5 w-3.5" />
              </button>
            )}
            {isTrash ? (
              <button
                type="button"
                disabled={selectedItems.length === 0 || batchBusy}
                onClick={() => onRestoreMessages(selectedItems)}
                title={t.mailAppRestoreFromTrash}
                aria-label={t.mailAppRestoreFromTrash}
                className={iconBtnClass}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={selectedItems.length === 0 || batchBusy}
                onClick={() => onTrashMessages(selectedItems)}
                title={t.mailAppMoveToTrash}
                aria-label={t.mailAppMoveToTrash}
                className={`${iconBtnClass} ${
                  isDark ? 'hover:!text-[#ff453a]' : 'hover:!text-[#ff3b30]'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {loading && messages.length === 0 ? (
          <div className="space-y-2 p-1.5">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className={`animate-pulse rounded-[10px] p-2.5 ${
                  isDark ? 'bg-white/[0.04]' : 'bg-black/[0.03]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className={`h-3 w-24 rounded ${isDark ? 'bg-white/12' : 'bg-black/10'}`} />
                  <div className={`h-2.5 w-10 rounded ${isDark ? 'bg-white/8' : 'bg-black/8'}`} />
                </div>
                <div className={`mt-2 h-3 w-4/5 rounded ${isDark ? 'bg-white/10' : 'bg-black/10'}`} />
                <div className={`mt-1.5 h-2.5 w-3/5 rounded ${isDark ? 'bg-white/6' : 'bg-black/6'}`} />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <CheckCheck
              className={`mb-2 h-7 w-7 ${isDark ? 'text-white/22' : 'text-black/20'}`}
              strokeWidth={1.6}
            />
            <div
              className={`text-[12.5px] font-medium ${
                isDark ? 'text-white/50' : 'text-[#8e8e93]'
              }`}
            >
              {searchQuery.trim()
                ? t.mailAppEmptySearch
                : filterMode === 'unread'
                ? t.mailWidgetEmptyUnread
                : t.mailAppEmptyFolder}
            </div>
          </div>
        ) : (
          <div className="space-y-0.5 pt-0.5">
            {messages.map((msg) => {
              const key = makeMailItemKey(msg.provider, msg.id);
              const active = activeKey === key;
              const checked = selectedKeys.has(key);
              const isStarred = starredKeys.has(key) || folder === 'starred';
              const avatarBg = getSenderAvatarColor(msg.fromEmail || msg.from);

              return (
                <div
                  key={key}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (selectMode) {
                      onToggleSelectItem(key);
                    } else {
                      onSelectMessage(msg);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (selectMode) onToggleSelectItem(key);
                      else onSelectMessage(msg);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextState({ x: e.clientX, y: e.clientY, msg });
                  }}
                  className={`group relative flex items-start gap-2.5 rounded-[10px] px-2.5 py-2 transition-colors cursor-pointer select-none ${
                    active
                      ? isDark
                        ? 'bg-[#0a84ff]/24 text-white'
                        : 'bg-[#007aff] text-white shadow-xs'
                      : checked
                      ? isDark
                        ? 'bg-white/[0.09]'
                        : 'bg-[#007aff]/10'
                      : isDark
                      ? 'hover:bg-white/[0.055]'
                      : 'hover:bg-black/[0.04]'
                  }`}
                >
                  {selectMode ? (
                    <span
                      className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition ${
                        checked
                          ? 'border-[#007aff] bg-[#007aff] text-white'
                          : isDark
                          ? 'border-white/28 bg-white/[0.04]'
                          : 'border-black/22 bg-white'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 stroke-[2.6]" />}
                    </span>
                  ) : (
                    <div className="relative mt-0.5 shrink-0">
                      <span
                        style={{ backgroundColor: avatarBg }}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[11.5px] font-semibold text-white"
                      >
                        {getSenderInitial(msg.from)}
                      </span>
                      {msg.unread && (
                        <span
                          className={`absolute -left-1.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${
                            active && !isDark ? 'bg-white' : 'bg-[#007aff]'
                          }`}
                        />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`truncate text-[12.5px] ${
                            msg.unread ? 'font-semibold' : 'font-medium'
                          }`}
                        >
                          {msg.from}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1 py-0.2 text-[9.5px] font-semibold uppercase leading-tight ${
                            active && !isDark
                              ? 'bg-white/20 text-white'
                              : msg.provider === 'gmail'
                              ? isDark
                                ? 'bg-[#ea4335]/20 text-[#ff8a80]'
                                : 'bg-[#ea4335]/10 text-[#c5221f]'
                              : isDark
                              ? 'bg-[#0078d4]/22 text-[#7cc4ff]'
                              : 'bg-[#0078d4]/10 text-[#006cbe]'
                          }`}
                        >
                          {msg.provider === 'gmail' ? 'G' : 'O'}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span
                          className={`text-[10.5px] tabular-nums ${
                            active && !isDark
                              ? 'text-white/82'
                              : isDark
                              ? 'text-white/44'
                              : 'text-[#8e8e93]'
                          }`}
                        >
                          {formatListTimestamp(msg.timestamp)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleStarMessage(msg);
                          }}
                          aria-label={isStarred ? t.mailAppUnstar : t.mailAppStar}
                          className={`rounded p-0.5 transition-opacity cursor-pointer ${
                            isStarred
                              ? 'opacity-100 text-[#ffcc00]'
                              : active && !isDark
                              ? 'opacity-0 group-hover:opacity-80 text-white'
                              : isDark
                              ? 'opacity-0 group-hover:opacity-70 text-white/65'
                              : 'opacity-0 group-hover:opacity-70 text-[#6c6c70]'
                          }`}
                        >
                          <Star
                            className="h-3 w-3"
                            fill={isStarred ? 'currentColor' : 'none'}
                          />
                        </button>
                      </div>
                    </div>

                    <div
                      className={`mt-0.5 truncate text-[12px] ${
                        msg.unread ? 'font-semibold' : 'font-normal'
                      } ${
                        active && !isDark
                          ? 'text-white'
                          : isDark
                          ? 'text-white/88'
                          : 'text-[#1c1c1e]'
                      }`}
                    >
                      {msg.subject}
                    </div>

                    <div
                      className={`mt-0.5 truncate text-[11px] ${
                        active && !isDark
                          ? 'text-white/76'
                          : isDark
                          ? 'text-white/46'
                          : 'text-[#6c6c70]'
                      }`}
                    >
                      {msg.snippet || ' '}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {contextState && (
        <ContextMenu
          x={contextState.x}
          y={contextState.y}
          isDark={isDark}
          entries={contextEntries}
          onClose={() => setContextState(null)}
        />
      )}
    </div>
  );
};
