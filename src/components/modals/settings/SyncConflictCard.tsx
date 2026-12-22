import React, { useMemo, useState } from 'react';
import { AlertTriangle, CloudDownload, CloudUpload, GitMerge, Loader2 } from 'lucide-react';
import type { PersistedState } from '../../../types';
import type { SyncConflictPayload } from '../../../services/supabase/types';
import { resolvePendingSyncConflict } from '../../../services/sync/storeBridge';
import type { ConflictResolutionStrategy } from '../../../services/sync/syncEngine';
import { useT } from '../../../i18n';
import { getSettingsButtonClasses } from './settingsPrimitives';

interface SyncConflictCardProps {
  conflict: SyncConflictPayload;
  isDark: boolean;
}

interface StateSummaryStats {
  screens: number;
  widgets: number;
  todos: number;
  notes: number;
  habits: number;
  events: number;
}

function summarizeState(state: PersistedState): StateSummaryStats {
  const screens = Array.isArray(state.screens) ? state.screens : [];
  let widgets = 0;
  for (const sc of screens) {
    if (Array.isArray(sc.layout)) {
      widgets += sc.layout.length;
    }
  }
  return {
    screens: screens.length,
    widgets,
    todos: Array.isArray(state.todos) ? state.todos.length : 0,
    notes: Array.isArray(state.notes) ? state.notes.length : 0,
    habits: Array.isArray(state.habits) ? state.habits.length : 0,
    events: Array.isArray(state.calendarEvents) ? state.calendarEvents.length : 0,
  };
}

export const SyncConflictCard: React.FC<SyncConflictCardProps> = ({ conflict, isDark }) => {
  const t = useT();
  const [resolving, setResolving] = useState<ConflictResolutionStrategy | null>(null);
  const { primaryBtnClass, secondaryBtnClass } = getSettingsButtonClasses(isDark);

  const localStats = useMemo(() => summarizeState(conflict.localState), [conflict.localState]);
  const remoteStats = useMemo(
    () => summarizeState(conflict.remoteSnapshot.state_json),
    [conflict.remoteSnapshot.state_json]
  );

  const handleResolve = async (strategy: ConflictResolutionStrategy) => {
    if (resolving) return;
    setResolving(strategy);
    try {
      await resolvePendingSyncConflict(strategy);
    } finally {
      setResolving(null);
    }
  };

  const remoteUpdated = new Date(conflict.remoteSnapshot.updated_at);
  const remoteTimeLabel = Number.isNaN(remoteUpdated.getTime())
    ? conflict.remoteSnapshot.updated_at
    : remoteUpdated.toLocaleString();

  const isInitialLogin = conflict.reason === 'initial_login';
  const formatSummary = (stats: StateSummaryStats) =>
    t.accountConflictSummaryTemplate
      .replace('{screens}', String(stats.screens))
      .replace('{widgets}', String(stats.widgets))
      .replace('{todos}', String(stats.todos))
      .replace('{notes}', String(stats.notes))
      .replace('{habits}', String(stats.habits))
      .replace('{events}', String(stats.events));

  const pillClass = isDark
    ? 'rounded-[10px] bg-black/22 px-3 py-2 text-[11.5px] leading-relaxed ring-1 ring-inset ring-white/[0.08]'
    : 'rounded-[10px] bg-white/70 px-3 py-2 text-[11.5px] leading-relaxed ring-1 ring-inset ring-black/[0.06]';

  return (
    <div
      className={`rounded-[14px] p-4 space-y-3 ${
        isDark
          ? 'bg-[#ff9f0a]/12 ring-1 ring-inset ring-[#ff9f0a]/30 text-white/92'
          : 'bg-[#ff9500]/9 ring-1 ring-inset ring-[#ff9500]/28 text-[#1d1d1f]'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          className={`mt-0.5 h-4 w-4 shrink-0 ${isDark ? 'text-[#ffd60a]' : 'text-[#c97200]'}`}
        />
        <div className="min-w-0 space-y-1">
          <div className="text-[13px] font-semibold">
            {isInitialLogin ? t.accountConflictInitialTitle : t.accountConflictRevisionTitle}
          </div>
          <p className={`text-[12px] leading-relaxed ${isDark ? 'text-white/70' : 'text-[#555559]'}`}>
            {isInitialLogin ? t.accountConflictInitialDesc : t.accountConflictRevisionDesc}
          </p>
          <p className={`text-[11px] ${isDark ? 'text-white/48' : 'text-[#6e6e73]'}`}>
            {t.accountConflictMeta
              .replace('{rev}', String(conflict.remoteSnapshot.revision))
              .replace('{time}', remoteTimeLabel)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className={pillClass}>
          <div className={`font-semibold ${isDark ? 'text-white/85' : 'text-[#1d1d1f]'}`}>
            {t.accountConflictLocalLabel}
          </div>
          <div className={isDark ? 'text-white/62' : 'text-[#6e6e73]'}>
            {formatSummary(localStats)}
          </div>
        </div>
        <div className={pillClass}>
          <div className={`font-semibold ${isDark ? 'text-white/85' : 'text-[#1d1d1f]'}`}>
            {t.accountConflictRemoteLabel}
          </div>
          <div className={isDark ? 'text-white/62' : 'text-[#6e6e73]'}>
            {formatSummary(remoteStats)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isInitialLogin ? (
          <>
            <button
              type="button"
              disabled={Boolean(resolving)}
              onClick={() => void handleResolve('use_remote')}
              className={primaryBtnClass}
            >
              {resolving === 'use_remote' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudDownload className="h-3.5 w-3.5" />
              )}
              <span>{t.accountConflictUseRemoteRecommendedBtn}</span>
            </button>

            <button
              type="button"
              disabled={Boolean(resolving)}
              onClick={() => void handleResolve('merge')}
              className={secondaryBtnClass}
            >
              {resolving === 'merge' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <GitMerge className="h-3.5 w-3.5" />
              )}
              <span>{t.accountConflictMergePlainBtn}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={Boolean(resolving)}
              onClick={() => void handleResolve('merge')}
              className={primaryBtnClass}
            >
              {resolving === 'merge' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <GitMerge className="h-3.5 w-3.5" />
              )}
              <span>{t.accountConflictMergeBtn}</span>
            </button>

            <button
              type="button"
              disabled={Boolean(resolving)}
              onClick={() => void handleResolve('use_remote')}
              className={secondaryBtnClass}
            >
              {resolving === 'use_remote' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudDownload className="h-3.5 w-3.5" />
              )}
              <span>{t.accountConflictUseRemoteBtn}</span>
            </button>
          </>
        )}

        <button
          type="button"
          disabled={Boolean(resolving)}
          onClick={() => void handleResolve('use_local')}
          className={secondaryBtnClass}
        >
          {resolving === 'use_local' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <CloudUpload className="h-3.5 w-3.5" />
          )}
          <span>{t.accountConflictUseLocalBtn}</span>
        </button>
      </div>
    </div>
  );
};
