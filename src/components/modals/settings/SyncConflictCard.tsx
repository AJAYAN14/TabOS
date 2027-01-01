import React, { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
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
    } catch (err) {
      console.error('[TabOS] Failed to resolve sync conflict:', err);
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

  const boxClass = isDark
    ? 'min-w-0 rounded-[12px] bg-black/22 px-3 py-2.5 text-[11.5px] leading-relaxed ring-1 ring-inset ring-white/[0.08]'
    : 'min-w-0 rounded-[12px] bg-white/90 px-3 py-2.5 text-[11.5px] leading-relaxed ring-1 ring-inset ring-black/[0.05]';

  return (
    <div
      className={`min-w-0 rounded-[16px] p-4 space-y-3 ${
        isDark
          ? 'bg-[#ff9f0a]/10 ring-1 ring-inset ring-[#ff9f0a]/26 text-white/92'
          : 'bg-[#ff9500]/[0.07] ring-1 ring-inset ring-[#ff9500]/24 text-[#1c1c1e]'
      }`}
    >
      <div className="min-w-0 space-y-1">
        <div className="text-[13px] font-semibold">
          {isInitialLogin ? t.accountConflictInitialTitle : t.accountConflictRevisionTitle}
        </div>
        <p className={`text-[12px] leading-relaxed break-words ${isDark ? 'text-white/68' : 'text-[#555559]'}`}>
          {isInitialLogin ? t.accountConflictInitialDesc : t.accountConflictRevisionDesc}
        </p>
        <p className={`text-[11px] tabular-nums ${isDark ? 'text-white/46' : 'text-[#6c6c70]'}`}>
          {t.accountConflictMeta
            .replace('{rev}', String(conflict.remoteSnapshot.revision))
            .replace('{time}', remoteTimeLabel)}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className={boxClass}>
          <div className={`font-semibold ${isDark ? 'text-white/86' : 'text-[#1c1c1e]'}`}>
            {t.accountConflictLocalLabel}
          </div>
          <div className={`break-words tabular-nums ${isDark ? 'text-white/60' : 'text-[#6c6c70]'}`}>
            {formatSummary(localStats)}
          </div>
        </div>
        <div className={boxClass}>
          <div className={`font-semibold ${isDark ? 'text-white/86' : 'text-[#1c1c1e]'}`}>
            {t.accountConflictRemoteLabel}
          </div>
          <div className={`break-words tabular-nums ${isDark ? 'text-white/60' : 'text-[#6c6c70]'}`}>
            {formatSummary(remoteStats)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {isInitialLogin ? (
          <>
            <button
              type="button"
              disabled={Boolean(resolving)}
              onClick={() => void handleResolve('use_remote')}
              className={primaryBtnClass}
            >
              {resolving === 'use_remote' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{t.accountConflictUseRemoteRecommendedBtn}</span>
            </button>

            <button
              type="button"
              disabled={Boolean(resolving)}
              onClick={() => void handleResolve('merge')}
              className={secondaryBtnClass}
            >
              {resolving === 'merge' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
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
              {resolving === 'merge' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{t.accountConflictMergeBtn}</span>
            </button>

            <button
              type="button"
              disabled={Boolean(resolving)}
              onClick={() => void handleResolve('use_remote')}
              className={secondaryBtnClass}
            >
              {resolving === 'use_remote' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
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
          {resolving === 'use_local' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>{t.accountConflictUseLocalBtn}</span>
        </button>
      </div>
    </div>
  );
};
