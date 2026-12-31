import React from 'react';
import { History, MessageSquare, PanelLeft, Search, Settings, Trash2 } from 'lucide-react';
import type { AiChatSession } from '../../../platform/aiSessions';
import type { useT } from '../../../i18n';
import { useAppStore } from '../../../store/useAppStore';
import { formatShortcutLabel, resolveShortcutMap } from '../../../utils/shortcuts';
import { CollapsibleSidebar } from '../../ui/CollapsibleSidebar';

interface AiAssistantSidebarProps {
  showSidebar: boolean;
  isDark: boolean;
  lang: string;
  t: ReturnType<typeof useT>;
  borderClass: string;
  textSecondary: string;
  textSubtle: string;
  iconBtnClass: string;
  historyQuery: string;
  onHistoryQueryChange: (value: string) => void;
  sessions: AiChatSession[];
  filteredSessions: AiChatSession[];
  sessionId: string;
  onToggleSidebar: () => void;
  onClearHistory: () => void;
  onSelectSession: (sess: AiChatSession) => void;
  onDeleteSession: (e: React.MouseEvent, id: string) => void;
  onOpenAiSettings: () => void;
}

export const AiAssistantSidebar: React.FC<AiAssistantSidebarProps> = ({
  showSidebar,
  isDark,
  lang,
  t,
  borderClass,
  textSecondary,
  textSubtle,
  iconBtnClass,
  historyQuery,
  onHistoryQueryChange,
  sessions,
  filteredSessions,
  sessionId,
  onToggleSidebar,
  onClearHistory,
  onSelectSession,
  onDeleteSession,
  onOpenAiSettings,
}) => {
  const shortcutsOverrides = useAppStore((s) => s.settings.shortcuts);
  const toggleAiShortcut = formatShortcutLabel(
    resolveShortcutMap(shortcutsOverrides).toggleAi
  );

  return (
    <CollapsibleSidebar
      open={showSidebar}
      widthClass="w-[248px]"
      className={
        isDark
          ? 'border-white/[0.08] bg-[#262629]'
          : 'border-black/[0.07] bg-[#f2f2f7]'
      }
      innerClassName="relative select-none"
    >
        <header className="flex h-[52px] shrink-0 items-center justify-end px-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={t.aiAssistantHistory}
            title={t.aiAssistantHistory}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition active:scale-95 cursor-pointer ${iconBtnClass}`}
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
        </header>

        <div className="px-3 pb-2">
          <div className="relative">
            <Search
              className={`pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${textSubtle}`}
            />
            <input
              type="text"
              value={historyQuery}
              onChange={(e) => onHistoryQueryChange(e.target.value)}
              placeholder={`${t.aiAssistantHistory}…`}
              className={`w-full rounded-lg border py-1.5 pl-8 pr-2.5 text-[12px] outline-none transition ${borderClass} ${
                isDark
                  ? 'bg-white/[0.04] text-white/90 placeholder:text-white/35 focus:border-white/25'
                  : 'bg-white text-[#1c1c1e] placeholder:text-[#8e8e93] focus:border-[#1c1c1e]/30'
              }`}
            />
          </div>
        </div>

        <div className={`flex items-center justify-between px-3.5 py-1.5 text-[11.5px] ${textSubtle}`}>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <History className="h-3 w-3" />
            <span>
              {t.aiAssistantHistory} ({sessions.length}/10)
            </span>
          </span>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              title={t.aiAssistantClearHistory}
              className={`inline-flex items-center gap-1 rounded-md p-1 transition cursor-pointer ${
                isDark ? 'text-white/45 hover:text-[#ff6961]' : 'text-[#8e8e93] hover:text-[#ff3b30]'
              }`}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
          {filteredSessions.length === 0 ? (
            <p className={`px-2 py-8 text-center text-[12px] leading-relaxed ${textSecondary}`}>
              {t.aiAssistantHistoryEmpty}
            </p>
          ) : (
            filteredSessions.map((sess) => {
              const active = sess.id === sessionId;
              return (
                <div
                  key={sess.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectSession(sess)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectSession(sess);
                    }
                  }}
                  className={`group flex items-start gap-2 rounded-[10px] px-2.5 py-2 text-left transition active:scale-[0.985] cursor-pointer ${
                    active
                      ? isDark
                        ? 'bg-white/[0.1] text-white'
                        : 'bg-white text-[#1c1c1e] shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.05]'
                      : isDark
                      ? 'text-white/72 hover:bg-white/[0.05]'
                      : 'text-[#3a3a3c] hover:bg-black/[0.04]'
                  }`}
                >
                  <MessageSquare
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      active ? (isDark ? 'text-white' : 'text-[#1c1c1e]') : textSubtle
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium">{sess.title}</div>
                    <div className={`mt-0.5 text-[11px] tabular-nums ${textSubtle}`}>
                      {new Date(sess.updatedAt).toLocaleString(lang, {
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => onDeleteSession(e, sess.id)}
                    className="opacity-0 group-hover:opacity-100 rounded-full p-1 text-[#8e8e93] hover:text-[#ff3b30] transition cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className={`flex items-center justify-between border-t px-3.5 py-2 text-[11.5px] ${borderClass} ${textSubtle}`}>
          <span>{toggleAiShortcut}</span>
          <button
            type="button"
            onClick={onOpenAiSettings}
            title={t.aiSettingsTab}
            className={`flex h-6 w-6 items-center justify-center rounded-md transition cursor-pointer ${iconBtnClass}`}
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
    </CollapsibleSidebar>
  );
};
