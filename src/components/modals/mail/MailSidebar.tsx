import React from 'react';
import {
  AlertOctagon,
  FileText,
  Inbox,
  Layers,
  Mail,
  PanelLeft,
  Send,
  Settings,
  SquarePen,
  Star,
  Trash2,
} from 'lucide-react';
import type { MailProvider } from '../../../types';
import type { MailAccountStatus, MailFolder } from '../../../platform/mail/types';
import { useT } from '../../../i18n';
import { CollapsibleSidebar } from '../../ui/CollapsibleSidebar';
import type { MailAccountScope } from './mailModalTypes';

interface MailSidebarProps {
  open: boolean;
  isDark: boolean;
  accountScope: MailAccountScope;
  selectedFolder: MailFolder;
  statuses: Record<MailProvider, MailAccountStatus>;
  inboxUnreadCount: number;
  onToggleSidebar: () => void;
  onSelectAccountScope: (scope: MailAccountScope) => void;
  onSelectFolder: (folder: MailFolder) => void;
  onComposeNew: () => void;
  onOpenMailSettings?: () => void;
}

export const MailSidebar: React.FC<MailSidebarProps> = ({
  open,
  isDark,
  accountScope,
  selectedFolder,
  statuses,
  inboxUnreadCount,
  onToggleSidebar,
  onSelectAccountScope,
  onSelectFolder,
  onComposeNew,
  onOpenMailSettings,
}) => {
  const t = useT();

  const folders: Array<{ id: MailFolder; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: 'inbox',
      label: t.mailAppFolderInbox,
      icon: <Inbox className="h-4 w-4 shrink-0" />,
      badge: inboxUnreadCount > 0 ? inboxUnreadCount : undefined,
    },
    {
      id: 'starred',
      label: t.mailAppFolderStarred,
      icon: <Star className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'sent',
      label: t.mailAppFolderSent,
      icon: <Send className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'drafts',
      label: t.mailAppFolderDrafts,
      icon: <FileText className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'spam',
      label: t.mailAppFolderSpam,
      icon: <AlertOctagon className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'trash',
      label: t.mailAppFolderTrash,
      icon: <Trash2 className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'all',
      label: t.mailAppFolderAll,
      icon: <Layers className="h-4 w-4 shrink-0" />,
    },
  ];

  const sectionTitleClass = `px-2.5 pb-1 text-[11px] font-semibold tracking-wide ${
    isDark ? 'text-white/40' : 'text-[#8e8e93]'
  }`;

  const iconBtnClass = `flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors cursor-pointer ${
    isDark
      ? 'text-white/68 hover:bg-white/[0.10] hover:text-white'
      : 'text-[#6c6c70] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
  }`;

  return (
    <CollapsibleSidebar
      open={open}
      widthClass="w-[214px]"
      className={
        isDark
          ? 'border-white/[0.08] bg-[#19191c]'
          : 'border-black/[0.07] bg-[#f4f4f6]'
      }
    >
      <div className="flex h-[52px] shrink-0 items-center justify-end gap-1 pl-[76px] pr-2.5">
        <button
          type="button"
          onClick={onComposeNew}
          aria-label={t.mailAppCompose}
          title={`${t.mailAppCompose} (⌘/Ctrl+N)`}
          className={iconBtnClass}
        >
          <SquarePen className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={t.mailAppSidebarToggle}
          title={t.mailAppSidebarToggle}
          className={iconBtnClass}
        >
          <PanelLeft className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-2.5 pb-3 pt-1">
        <div>
          <div className={sectionTitleClass}>{t.mailAppAccountsSection}</div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => onSelectAccountScope('all')}
              className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
                accountScope === 'all'
                  ? isDark
                    ? 'bg-[#0a84ff]/22 text-[#6ab4ff]'
                    : 'bg-[#007aff]/12 text-[#007aff]'
                  : isDark
                  ? 'text-white/82 hover:bg-white/[0.06]'
                  : 'text-[#1c1c1e] hover:bg-black/[0.04]'
              }`}
            >
              <Mail className="h-4 w-4 shrink-0" />
              <span className="truncate">{t.mailAppAllAccounts}</span>
            </button>

            {(['gmail', 'outlook'] as const).map((provider) => {
              const st = statuses[provider];
              const active = accountScope === provider;
              const label = provider === 'gmail' ? 'Gmail' : 'Outlook';
              const dotClass = st.connected
                ? st.expired
                  ? 'bg-[#ff9f0a]'
                  : 'bg-[#34c759]'
                : isDark
                ? 'bg-white/25'
                : 'bg-black/22';

              return (
                <button
                  key={provider}
                  type="button"
                  onClick={() => onSelectAccountScope(provider)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                    active
                      ? isDark
                        ? 'bg-[#0a84ff]/22 text-[#6ab4ff]'
                        : 'bg-[#007aff]/12 text-[#007aff]'
                      : isDark
                      ? 'text-white/82 hover:bg-white/[0.06]'
                      : 'text-[#1c1c1e] hover:bg-black/[0.04]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
                      <span className="truncate text-[12.5px] font-medium">{label}</span>
                    </div>
                    {st.accountEmail && (
                      <div
                        className={`truncate pl-4 text-[10.5px] ${
                          active
                            ? isDark
                              ? 'text-[#6ab4ff]/80'
                              : 'text-[#007aff]/75'
                            : isDark
                            ? 'text-white/42'
                            : 'text-[#8e8e93]'
                        }`}
                      >
                        {st.accountEmail}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className={sectionTitleClass}>{t.mailAppFoldersSection}</div>
          <div className="space-y-0.5">
            {folders.map((folder) => {
              const active = selectedFolder === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => onSelectFolder(folder.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? isDark
                        ? 'bg-white/[0.12] text-white'
                        : 'bg-black/[0.075] text-[#1c1c1e]'
                      : isDark
                      ? 'text-white/76 hover:bg-white/[0.06]'
                      : 'text-[#3a3a3c] hover:bg-black/[0.04]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={
                        active
                          ? isDark
                            ? 'text-[#409cff]'
                            : 'text-[#007aff]'
                          : isDark
                          ? 'text-white/52'
                          : 'text-[#6c6c70]'
                      }
                    >
                      {folder.icon}
                    </span>
                    <span className="truncate">{folder.label}</span>
                  </span>
                  {folder.badge !== undefined && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.2 text-[10.5px] font-semibold tabular-nums ${
                        active
                          ? isDark
                            ? 'bg-white/[0.18] text-white'
                            : 'bg-white text-[#1c1c1e] shadow-2xs'
                          : isDark
                          ? 'text-white/48'
                          : 'text-[#6c6c70]'
                      }`}
                    >
                      {folder.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {onOpenMailSettings && (
        <div
          className={`shrink-0 border-t px-2.5 py-2.5 ${
            isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
          }`}
        >
          <button
            type="button"
            onClick={onOpenMailSettings}
            className={`flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors cursor-pointer ${
              isDark
                ? 'text-white/68 hover:bg-white/[0.07] hover:text-white'
                : 'text-[#6c6c70] hover:bg-black/[0.05] hover:text-[#1c1c1e]'
            }`}
          >
            <Settings className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.mailWidgetOpenSettings}</span>
          </button>
        </div>
      )}
    </CollapsibleSidebar>
  );
};
