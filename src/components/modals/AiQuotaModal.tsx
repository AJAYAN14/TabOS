import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Code2,
  Edit3,
  ExternalLink,
  Globe,
  KeyRound,
  Layers,
  PanelLeft,
  Pin,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AiQuotaAccountConfig,
  AiQuotaCacheMap,
  AiQuotaProviderId,
  AiQuotaSnapshot,
} from '../../types';
import { flushPendingPersist, useAppStore } from '../../store/useAppStore';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useMacWindowMotion } from '../../hooks/useMacWindowMotion';
import { useGenieWindowBinding } from '../../hooks/motion/useGenieWindowBinding';
import { getViewportVminPx, useSquircle } from '../../hooks/useSquircle';
import { LiquidSwitch } from '../ui/LiquidControls';
import {
  MacSegmentedControl,
  MacWindowCornerControls,
  MacWindowShell,
} from '../ui/Modal';
import { CollapsibleSidebar } from '../ui/CollapsibleSidebar';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import {
  formatQuotaUpdatedAgo,
  formatResetCountdown,
  getAiQuotaProviderMeta,
  getDisplayPercent,
  getSnapshotPrimaryPercent,
} from '../../engine/aiQuota';
import {
  checkAiQuotaAccountPermission,
  isAiQuotaExtensionEnv,
  loadAiQuotaCache,
  loadAiQuotaHistory,
  refreshAllAiQuotas,
  refreshSingleAiQuota,
  requestAiQuotaAccountPermission,
  requestAiQuotaAccountsPermissions,
  subscribeAiQuotaCache,
  subscribeAiQuotaHistory,
  syncAiQuotaBackgroundAlarm,
} from '../../platform/aiQuotaService';
import {
  createEmptyAiQuotaHistory,
  type AiQuotaHistoryStore,
} from '../../engine/aiQuotaHistory';
import { AiQuotaActivityCard } from './ai-quota/AiQuotaActivityCard';
import { useToastStore } from '../../store/useToastStore';
import {
  getQuotaStatusMeta,
  hexToRgba,
  ProviderBrandBadge,
  QuotaProgressBar,
  QuotaRingGauge,
  resolveQuotaAccentColor,
} from '../widgets/aiQuotaVisuals';
import { AiQuotaDetailDrawer } from './ai-quota/AiQuotaDetailDrawer';
import {
  AiQuotaAccountSheet,
  type AiQuotaAccountFormState,
} from './ai-quota/AiQuotaAccountSheet';

type FilterSection = 'all' | 'browser' | 'coding-plan' | 'api-balance' | 'alerts';

interface AiQuotaModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  onClose: () => void;
}

function createFormForProvider(providerId: AiQuotaProviderId): AiQuotaAccountFormState {
  const meta = getAiQuotaProviderMeta(providerId);
  return {
    providerId,
    name: meta.name,
    authMode: meta.defaultAuthMode,
    apiKey: '',
    cookie: '',
    workspaceId: '',
    region: '',
    customConfigJson:
      providerId === 'custom'
        ? JSON.stringify(
            {
              url: 'https://api.example.com/v1/credits',
              method: 'GET',
              currency: 'USD',
              balances: [{ label: '剩余余额', path: 'data.balance', format: 'money' }],
            },
            null,
            2
          )
        : '',
    enabled: true,
    pinned: false,
  };
}

function accountToForm(acc: AiQuotaAccountConfig): AiQuotaAccountFormState {
  return {
    id: acc.id,
    providerId: acc.providerId,
    name: acc.name,
    authMode: acc.authMode,
    apiKey: acc.apiKey ?? '',
    cookie: acc.cookie ?? '',
    workspaceId: acc.extra?.workspaceId ?? '',
    region: acc.extra?.region ?? '',
    customConfigJson: acc.extra?.customConfigJson ?? '',
    enabled: acc.enabled,
    pinned: Boolean(acc.pinned),
  };
}

const EMPTY_SHOWCASE_PROVIDERS: readonly AiQuotaProviderId[] = [
  'claude',
  'codex',
  'gemini',
  'deepseek',
  'kimi-code',
  'minimax',
];

const getAiQuotaWindowRadius = () => getViewportVminPx(2.4);

export const AiQuotaModal: React.FC<AiQuotaModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  onClose,
}) => {
  const isDark = useSystemDark();
  const showToast = useToastStore((s) => s.showToast);

  const aiQuota = useAppStore((s) => s.aiQuota);
  const updateAiQuotaSettings = useAppStore((s) => s.updateAiQuotaSettings);
  const addAiQuotaAccount = useAppStore((s) => s.addAiQuotaAccount);
  const updateAiQuotaAccount = useAppStore((s) => s.updateAiQuotaAccount);
  const removeAiQuotaAccount = useAppStore((s) => s.removeAiQuotaAccount);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [fullscreen, setFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [filterSection, setFilterSection] = useState<FilterSection>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cache, setCache] = useState<AiQuotaCacheMap>({});
  const [history, setHistory] = useState<AiQuotaHistoryStore>(() => createEmptyAiQuotaHistory());
  const [permissionMap, setPermissionMap] = useState<Record<string, boolean>>({});
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshingIds, setRefreshingIds] = useState<Record<string, boolean>>({});
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);
  const [formState, setFormState] = useState<AiQuotaAccountFormState | null>(null);
  const [contentScrolled, setContentScrolled] = useState(false);

  const wasMinimizedRef = useRef(false);
  const prevOpenRef = useRef(false);

  const surfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: getAiQuotaWindowRadius,
    enabled: open && !fullscreen,
  });

  const { dialogRef, backdropRef, isClosing, requestClose } = useMacWindowMotion({
    open,
    onClose,
    fullscreen,
    skipEnterAnimation,
  });

  const {
    minimizedRef,
    skipEnterAnimationRef,
    handleMinimizeClick,
  } = useGenieWindowBinding({
    open,
    minimized,
    hiddenForGenie,
    skipEnterAnimation,
    dialogRef,
    backdropRef,
    dialogElementRef,
    backdropElementRef,
    onMinimizeWindow,
    onClose,
  });

  useEffect(() => {
    if (!open) {
      wasMinimizedRef.current = Boolean(minimizedRef.current);
      prevOpenRef.current = false;
      return;
    }
    registerModal();
    if (!prevOpenRef.current) {
      prevOpenRef.current = true;
      const isRestoring =
        wasMinimizedRef.current || Boolean(skipEnterAnimationRef.current);
      if (!isRestoring) {
        setFullscreen(false);
        setFormState(null);
        setDetailAccountId(null);
        setContentScrolled(false);
      }
    }
    return () => unregisterModal();
  }, [open, registerModal, unregisterModal, minimizedRef, skipEnterAnimationRef]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void loadAiQuotaCache().then((loaded) => {
      if (active) setCache(loaded);
    });
    void loadAiQuotaHistory().then((loaded) => {
      if (active) setHistory(loaded);
    });
    const unsub = subscribeAiQuotaCache((next) => {
      if (active) setCache(next);
    });
    const unsubHistory = subscribeAiQuotaHistory((next) => {
      if (active) setHistory(next);
    });
    return () => {
      active = false;
      unsub();
      unsubHistory();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all(
      aiQuota.accounts.map(
        async (acc) => [acc.id, await checkAiQuotaAccountPermission(acc)] as const
      )
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, boolean> = {};
      for (const [id, ok] of pairs) next[id] = ok;
      setPermissionMap(next);
    });
    return () => {
      active = false;
    };
  }, [open, aiQuota.accounts]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (formState) {
          setFormState(null);
        } else if (detailAccountId) {
          setDetailAccountId(null);
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, formState, detailAccountId, requestClose]);

  const accounts = aiQuota.accounts;
  const displayMode = aiQuota.percentageDisplay;

  const overview = useMemo(() => {
    let ok = 0;
    let alerts = 0;
    let latestUpdatedAt = 0;
    let peakAccount: AiQuotaAccountConfig | null = null;
    let peakPercent = -1;

    for (const acc of accounts) {
      const snap = cache[acc.id];
      const st = snap?.status;
      if (st === 'ok') ok++;
      else if (
        st === 'warning' ||
        st === 'exceeded' ||
        st === 'auth-required' ||
        st === 'error'
      ) {
        alerts++;
      }
      if (snap?.updatedAt && snap.updatedAt > latestUpdatedAt) {
        latestUpdatedAt = snap.updatedAt;
      }
      const pct = getSnapshotPrimaryPercent(snap);
      if (pct !== null && pct > peakPercent) {
        peakPercent = pct;
        peakAccount = acc;
      }
    }

    return {
      total: accounts.length,
      ok,
      alerts,
      latestUpdatedAt: latestUpdatedAt || undefined,
      peakAccount,
      peakPercent: peakPercent >= 0 ? peakPercent : null,
    };
  }, [accounts, cache]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      const meta = getAiQuotaProviderMeta(acc.providerId);
      const snap = cache[acc.id];
      if (filterSection === 'browser' && acc.authMode !== 'browser') return false;
      if (filterSection === 'coding-plan' && meta.category !== 'coding-plan') return false;
      if (filterSection === 'api-balance' && meta.category !== 'api-balance') return false;
      if (filterSection === 'alerts') {
        const st = snap?.status;
        if (
          st !== 'warning' &&
          st !== 'exceeded' &&
          st !== 'auth-required' &&
          st !== 'error'
        ) {
          return false;
        }
      }
      if (q) {
        return (
          acc.name.toLowerCase().includes(q) ||
          meta.name.toLowerCase().includes(q) ||
          acc.providerId.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [accounts, cache, filterSection, searchQuery]);

  const detailAccount = useMemo(
    () => accounts.find((a) => a.id === detailAccountId) ?? null,
    [accounts, detailAccountId]
  );

  const handleRefreshAll = async () => {
    if (refreshingAll || accounts.length === 0) return;
    setRefreshingAll(true);
    try {
      await requestAiQuotaAccountsPermissions(accounts);
      const pairs = await Promise.all(
        accounts.map(
          async (acc) => [acc.id, await checkAiQuotaAccountPermission(acc)] as const
        )
      );
      const nextPerm: Record<string, boolean> = {};
      for (const [id, ok] of pairs) nextPerm[id] = ok;
      setPermissionMap(nextPerm);

      const next = await refreshAllAiQuotas(accounts);
      setCache(next);
      showToast({ message: '已刷新全部 AI 额度' });
    } finally {
      setRefreshingAll(false);
    }
  };

  const handleRefreshOne = async (acc: AiQuotaAccountConfig) => {
    setRefreshingIds((prev) => ({ ...prev, [acc.id]: true }));
    try {
      const granted = await requestAiQuotaAccountPermission(acc);
      setPermissionMap((prev) => ({ ...prev, [acc.id]: granted }));
      if (!granted) {
        showToast({ message: '未获得对应平台域名授权' });
        return;
      }
      const snap = await refreshSingleAiQuota(acc);
      if (snap) {
        setCache((prev) => ({ ...prev, [acc.id]: snap }));
      }
    } finally {
      setRefreshingIds((prev) => ({ ...prev, [acc.id]: false }));
    }
  };

  const handleQuickAddBrowserPack = async () => {
    const quickIds: AiQuotaProviderId[] = [
      'claude',
      'codex',
      'cursor',
      'gemini',
      'minimax',
      'kimi-code',
    ];
    const existingProviders = new Set(accounts.map((a) => a.providerId));
    let added = 0;
    for (const pid of quickIds) {
      if (existingProviders.has(pid)) continue;
      const meta = getAiQuotaProviderMeta(pid);
      addAiQuotaAccount({
        providerId: pid,
        name: meta.name,
        authMode: 'browser',
        enabled: true,
        pinned: pid === 'claude',
      });
      added++;
    }
    void syncAiQuotaBackgroundAlarm();
    if (added > 0) {
      showToast({ message: `已一键添加 ${added} 个常用浏览器登录态平台` });
    } else {
      showToast({ message: '常用登录态平台均已添加' });
    }
  };

  const handleSaveForm = async () => {
    if (!formState) return;
    const meta = getAiQuotaProviderMeta(formState.providerId);
    const payload: Omit<AiQuotaAccountConfig, 'id' | 'order' | 'createdAt' | 'updatedAt'> = {
      providerId: formState.providerId,
      name: formState.name.trim() || meta.name,
      authMode: formState.authMode,
      ...(formState.apiKey.trim() ? { apiKey: formState.apiKey.trim() } : {}),
      ...(formState.cookie.trim() ? { cookie: formState.cookie.trim() } : {}),
      extra: {
        ...(formState.workspaceId.trim()
          ? { workspaceId: formState.workspaceId.trim() }
          : {}),
        ...(formState.region.trim() ? { region: formState.region.trim() } : {}),
        ...(formState.customConfigJson.trim()
          ? { customConfigJson: formState.customConfigJson.trim() }
          : {}),
      },
      enabled: formState.enabled,
      pinned: formState.pinned,
    };

    let targetId = formState.id;
    if (formState.id) {
      updateAiQuotaAccount(formState.id, payload);
    } else {
      targetId = addAiQuotaAccount(payload);
    }
    flushPendingPersist();
    setFormState(null);
    void syncAiQuotaBackgroundAlarm();

    if (targetId) {
      const tempAcc: AiQuotaAccountConfig = {
        ...payload,
        id: targetId,
        order: 0,
        createdAt: Date.now(),
      };
      const granted = await requestAiQuotaAccountPermission(tempAcc);
      setPermissionMap((prev) => ({ ...prev, [targetId!]: granted }));
      if (granted) {
        void handleRefreshOne(tempAcc);
      }
    }
  };

  if (!open && !minimized) return null;

  const textPrimary = isDark ? 'text-white/94' : 'text-[#1c1c1e]';
  const textSecondary = isDark ? 'text-white/60' : 'text-[#6e6e73]';
  const textMuted = isDark ? 'text-white/44' : 'text-[#8e8e93]';
  const trackColor = isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.08)';
  const bentoCardClass = isDark
    ? 'rounded-[16px] bg-white/[0.045] ring-1 ring-inset ring-white/[0.08]'
    : 'rounded-[16px] bg-[#f8f9fb] ring-1 ring-inset ring-black/[0.055]';

  const navItems: Array<{
    id: FilterSection;
    label: string;
    icon: React.FC<{ className?: string }>;
    count: number;
  }> = [
    { id: 'all', label: '全部平台', icon: Layers, count: accounts.length },
    {
      id: 'browser',
      label: '登录态直连',
      icon: Globe,
      count: accounts.filter((a) => a.authMode === 'browser').length,
    },
    {
      id: 'coding-plan',
      label: '编程套餐',
      icon: Code2,
      count: accounts.filter(
        (a) => getAiQuotaProviderMeta(a.providerId).category === 'coding-plan'
      ).length,
    },
    {
      id: 'api-balance',
      label: 'API 余额',
      icon: Wallet,
      count: accounts.filter(
        (a) => getAiQuotaProviderMeta(a.providerId).category === 'api-balance'
      ).length,
    },
    { id: 'alerts', label: '需关注', icon: AlertTriangle, count: overview.alerts },
  ];

  const activeNavLabel =
    navItems.find((item) => item.id === filterSection)?.label ?? '全部平台';

  const peakMeta = overview.peakAccount
    ? getAiQuotaProviderMeta(overview.peakAccount.providerId)
    : null;
  const peakSnap = overview.peakAccount ? cache[overview.peakAccount.id] : undefined;
  const peakAccent =
    peakMeta && overview.peakPercent !== null
      ? resolveQuotaAccentColor(peakMeta.color, peakSnap?.status, isDark)
      : isDark
      ? '#30d158'
      : '#34c759';

  return (
    <MacWindowShell
      open={open}
      minimized={minimized}
      fullscreen={fullscreen}
      hiddenForGenie={hiddenForGenie}
      isClosing={isClosing}
      dialogRef={dialogRef}
      backdropRef={backdropRef}
      onBackdropDismiss={requestClose}
      theme={isDark ? 'dark' : 'light'}
      backdropClassName="bg-[#1c1c20]/34 backdrop-blur-[8px]"
      radiusClassName="rounded-[2.4vmin]"
    >
        <div
          ref={surfaceRef}
          data-theme={isDark ? 'dark' : 'light'}
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`relative flex min-h-0 min-w-0 flex-1 overflow-hidden ${textPrimary} ${
            isDark
              ? 'bg-[#1c1c1e] ring-1 ring-inset ring-white/[0.12]'
              : 'bg-white ring-1 ring-inset ring-black/[0.08]'
          } ${fullscreen ? 'rounded-none' : 'rounded-[2.4vmin]'}`}
        >
          <MacWindowCornerControls
            positionClass="left-[18px] top-[20px]"
            variant={isDark ? 'dark' : 'light'}
            onClose={requestClose}
            onMinimize={onMinimizeWindow ? handleMinimizeClick : undefined}
            onToggleFullscreen={() => setFullscreen((v) => !v)}
            fullscreen={fullscreen}
          />

          <CollapsibleSidebar
            open={sidebarOpen}
            widthClass="w-[228px]"
            className={`select-none ${
              isDark
                ? 'border-white/[0.08] bg-[#262629]'
                : 'border-black/[0.07] bg-[#f2f2f7]'
            }`}
            innerClassName="relative flex min-h-0 flex-col pt-[52px]"
          >
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="px-4 pb-2">
                <span className={`text-[11px] font-semibold tracking-wide ${textMuted}`}>
                  AI 额度
                </span>
              </div>

              <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-2">
                {navItems.map((nav) => {
                  const Icon = nav.icon;
                  const active = filterSection === nav.id;
                  const isAlertBadge = nav.id === 'alerts' && nav.count > 0;
                  return (
                    <button
                      key={nav.id}
                      type="button"
                      onClick={() => setFilterSection(nav.id)}
                      className={`flex w-full items-center justify-between rounded-[10px] px-2.5 py-[7px] text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#007aff] font-medium text-white shadow-[0_1px_4px_rgba(0,122,255,0.26)]'
                          : isDark
                          ? 'text-white/82 hover:bg-white/[0.07]'
                          : 'text-[#1c1c1e] hover:bg-black/[0.05]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? 'text-white'
                              : isAlertBadge
                              ? 'text-[#ff9500]'
                              : isDark
                              ? 'text-white/55'
                              : 'text-[#6e6e73]'
                          }`}
                        />
                        <span className="truncate">{nav.label}</span>
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : isAlertBadge
                            ? 'bg-[#ff9500]/16 text-[#ff9500]'
                            : isDark
                            ? 'text-white/46'
                            : 'text-[#8e8e93]'
                        }`}
                      >
                        {nav.count}
                      </span>
                    </button>
                  );
                })}
              </nav>

              <div
                className={`space-y-3 border-t p-3.5 text-[12px] ${
                  isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
                }`}
              >
                <div>
                  <div className={`mb-1.5 text-[11px] font-medium ${textMuted}`}>
                    百分比视图
                  </div>
                  <MacSegmentedControl
                    dark={isDark}
                    value={displayMode}
                    onChange={(v) => updateAiQuotaSettings({ percentageDisplay: v })}
                    options={[
                      { id: 'used', label: '已用' },
                      { id: 'remaining', label: '剩余' },
                    ]}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className={textSecondary}>后台自动轮询</span>
                  <LiquidSwitch
                    checked={aiQuota.refreshMode === 'auto'}
                    onChange={(checked) => {
                      updateAiQuotaSettings({ refreshMode: checked ? 'auto' : 'manual' });
                      void syncAiQuotaBackgroundAlarm();
                    }}
                    ariaLabel="后台自动轮询"
                    dark={isDark}
                  />
                </div>

                {aiQuota.refreshMode === 'auto' && (
                  <div
                    className={`grid grid-cols-4 gap-1 rounded-[9px] p-[2.5px] ${
                      isDark ? 'bg-white/[0.08]' : 'bg-black/[0.055]'
                    }`}
                  >
                    {[1, 5, 10, 30].map((min) => {
                      const active = aiQuota.refreshIntervalMinutes === min;
                      return (
                        <button
                          key={min}
                          type="button"
                          onClick={() => {
                            updateAiQuotaSettings({ refreshIntervalMinutes: min });
                            void syncAiQuotaBackgroundAlarm();
                          }}
                          className={`rounded-[7px] py-1 text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                            active
                              ? isDark
                                ? 'bg-[#636366] text-white shadow-xs'
                                : 'bg-white text-[#1c1c1e] shadow-xs'
                              : isDark
                              ? 'text-white/58 hover:text-white/90'
                              : 'text-[#6e6e73] hover:text-[#1c1c1e]'
                          }`}
                        >
                          {min}m
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </CollapsibleSidebar>

          <div
            className={`flex min-w-0 flex-1 flex-col ${
              isDark ? 'bg-[#1c1c1e]' : 'bg-white'
            }`}
          >
            <header
              className={`flex h-[52px] shrink-0 items-center justify-between gap-3 px-4 transition-colors ${
                contentScrolled
                  ? isDark
                    ? 'border-b border-white/[0.08]'
                    : 'border-b border-black/[0.06]'
                  : 'border-b border-transparent'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <div
                  aria-hidden="true"
                  className={`shrink-0 transition-[width] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    sidebarOpen ? 'w-0' : 'w-[74px]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setSidebarOpen((v) => !v)}
                  title={sidebarOpen ? '收起边栏' : '展开边栏'}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] transition-colors cursor-pointer ${
                    isDark
                      ? 'text-white/74 hover:bg-white/[0.08] hover:text-white'
                      : 'text-[#6e6e73] hover:bg-black/[0.055] hover:text-[#1c1c1e]'
                  }`}
                >
                  <PanelLeft className="h-4 w-4" />
                </button>
                <h2 className="truncate text-[16px] font-semibold tracking-tight">
                  {activeNavLabel}
                </h2>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <div className="relative hidden sm:block sm:w-52">
                  <Search
                    className={`pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 ${textMuted}`}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜索平台..."
                    className={`h-8 w-full rounded-full pr-7 pl-8 text-[12.5px] outline-none transition ${
                      isDark
                        ? 'bg-white/[0.08] text-white placeholder:text-white/38 focus:bg-white/[0.11] focus:ring-2 focus:ring-[#0a84ff]/35'
                        : 'bg-black/[0.055] text-[#1c1c1e] placeholder:text-[#8e8e93] focus:bg-white focus:ring-2 focus:ring-[#007aff]/25'
                    }`}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="清空搜索"
                      className={`absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-0.5 cursor-pointer ${textMuted} hover:opacity-80`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleRefreshAll()}
                  disabled={refreshingAll || accounts.length === 0}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                    isDark
                      ? 'bg-white/[0.08] text-white/90 hover:bg-white/[0.14]'
                      : 'bg-black/[0.055] text-[#1c1c1e] hover:bg-black/[0.10]'
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingAll ? 'animate-spin' : ''}`} />
                  <span>刷新</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormState(createFormForProvider('claude'))}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#007aff] px-3.5 text-[12.5px] font-medium text-white shadow-[0_1px_4px_rgba(0,122,255,0.3)] transition-opacity hover:opacity-90 active:scale-[0.98] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
                  <span>添加平台</span>
                </button>
              </div>
            </header>

            <main
              className="flex-1 overflow-y-auto px-5 pb-6 pt-1"
              onScroll={(e) => {
                setContentScrolled(e.currentTarget.scrollTop > 8);
              }}
            >
              {accounts.length === 0 ? (
                <div className="flex h-full min-h-[380px] flex-col items-center justify-center py-10 text-center">
                  <div className="flex items-center -space-x-2">
                    {EMPTY_SHOWCASE_PROVIDERS.map((pid) => (
                      <div
                        key={pid}
                        className="rounded-[12px] p-0.5 transition-transform duration-200 hover:-translate-y-0.5"
                      >
                        <ProviderBrandBadge
                          meta={getAiQuotaProviderMeta(pid)}
                          isDark={isDark}
                          size="md"
                        />
                      </div>
                    ))}
                  </div>
                  <h3 className="mt-5 text-[19px] font-semibold tracking-tight">
                    统一掌控 27+ AI 平台配额与余额
                  </h3>
                  <p className={`mt-2 max-w-md text-[13px] leading-relaxed ${textSecondary}`}>
                    支持直接复用 Chrome 登录态查询 Claude、ChatGPT/Codex、Cursor、Gemini、MiniMax、Kimi、千问等用量窗口，同时支持 DeepSeek、OpenRouter、Copilot 等全部 API Key 余额监控。
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleQuickAddBrowserPack()}
                      className="inline-flex h-9 items-center gap-2 rounded-full bg-[#007aff] px-5 text-[13px] font-medium text-white shadow-[0_2px_10px_rgba(0,122,255,0.3)] transition-opacity hover:opacity-90 active:scale-[0.98] cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>一键导入常用登录态平台</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormState(createFormForProvider('deepseek'))}
                      className={`inline-flex h-9 items-center gap-2 rounded-full px-5 text-[13px] font-medium transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-white/[0.08] text-white hover:bg-white/[0.14]'
                          : 'bg-white text-[#1c1c1e] shadow-xs ring-1 ring-black/[0.07] hover:bg-black/[0.03]'
                      }`}
                    >
                      <KeyRound className="h-4 w-4" />
                      <span>添加 API Key 平台</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className={`flex items-center justify-between p-3.5 ${bentoCardClass}`}>
                      <div>
                        <div className={`text-[11.5px] font-medium ${textMuted}`}>已监控平台</div>
                        <div className="mt-1 flex items-baseline gap-2">
                          <span className="text-[22px] font-bold tracking-[-0.03em] tabular-nums leading-none">
                            {overview.total}
                          </span>
                          <span className={`text-[11.5px] ${textSecondary}`}>
                            {overview.alerts > 0
                              ? `${overview.alerts} 项需关注`
                              : '全部状态良好'}
                          </span>
                        </div>
                      </div>
                      <span
                        className="flex h-9 w-9 items-center justify-center rounded-full"
                        style={{
                          backgroundColor:
                            overview.alerts > 0
                              ? 'rgba(255, 149, 0, 0.14)'
                              : 'rgba(52, 199, 89, 0.14)',
                        }}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor:
                              overview.alerts > 0
                                ? isDark
                                  ? '#ff9f0a'
                                  : '#ff9500'
                                : isDark
                                ? '#30d158'
                                : '#34c759',
                          }}
                        />
                      </span>
                    </div>

                    <div className={`flex items-center justify-between gap-3 p-3.5 ${bentoCardClass}`}>
                      <div className="min-w-0">
                        <div className={`text-[11.5px] font-medium ${textMuted}`}>
                          {displayMode === 'remaining' ? '最低余量平台' : '最高水位平台'}
                        </div>
                        {overview.peakAccount && overview.peakPercent !== null ? (
                          <div className="mt-1 flex items-baseline gap-1.5">
                            <span className="truncate text-[14px] font-semibold">
                              {overview.peakAccount.name}
                            </span>
                            <span
                              className="shrink-0 text-[15px] font-bold tabular-nums"
                              style={{ color: peakAccent }}
                            >
                              {Math.round(getDisplayPercent(overview.peakPercent, displayMode))}%
                            </span>
                          </div>
                        ) : (
                          <div className={`mt-1 text-[13px] ${textSecondary}`}>暂无窗口数据</div>
                        )}
                      </div>
                      <QuotaRingGauge
                        percent={
                          overview.peakPercent !== null
                            ? displayMode === 'remaining'
                              ? getDisplayPercent(overview.peakPercent, 'remaining')
                              : overview.peakPercent
                            : 0
                        }
                        color={peakAccent}
                        trackColor={trackColor}
                        sizeClass="h-10 w-10"
                        strokeWidth={6}
                      />
                    </div>

                    <div className={`flex items-center justify-between p-3.5 ${bentoCardClass}`}>
                      <div className="min-w-0">
                        <div className={`text-[11.5px] font-medium ${textMuted}`}>同步状态</div>
                        <div className="mt-1 truncate text-[15px] font-semibold tabular-nums">
                          {formatQuotaUpdatedAgo(overview.latestUpdatedAt)}
                        </div>
                        <div className={`mt-0.5 text-[11px] ${textMuted}`}>
                          {aiQuota.refreshMode === 'auto'
                            ? `每 ${aiQuota.refreshIntervalMinutes} 分钟自动同步`
                            : '当前为手动刷新模式'}
                        </div>
                      </div>
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          isDark ? 'bg-white/[0.06] text-white/60' : 'bg-black/[0.04] text-[#6e6e73]'
                        }`}
                      >
                        <RefreshCw
                          className={`h-4 w-4 ${refreshingAll ? 'animate-spin text-[#007aff]' : ''}`}
                        />
                      </span>
                    </div>
                  </section>

                  <AiQuotaActivityCard
                    history={history}
                    isDark={isDark}
                    cardClassName={bentoCardClass}
                  />

                  {filteredAccounts.length === 0 ? (
                    <div className={`py-16 text-center text-[13px] ${textMuted}`}>
                      当前筛选条件下暂无平台账号
                    </div>
                  ) : (
                    <div
                      className={`grid gap-3.5 ${
                        fullscreen
                          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
                          : 'grid-cols-1 md:grid-cols-2'
                      }`}
                    >
                      {filteredAccounts.map((acc) => {
                        const meta = getAiQuotaProviderMeta(acc.providerId);
                        const snap: AiQuotaSnapshot | undefined = cache[acc.id];
                        const hasPerm = permissionMap[acc.id] !== false;
                        const isBusy = Boolean(refreshingIds[acc.id]);
                        const accent = resolveQuotaAccentColor(
                          meta.color,
                          snap?.status,
                          isDark
                        );
                        const statusMeta = getQuotaStatusMeta(snap?.status, isDark);
                        const primaryWin = snap?.windows[0];
                        const primaryBalance = snap?.balances[0];

                        return (
                          <div
                            key={acc.id}
                            onClick={() => setDetailAccountId(acc.id)}
                            className={`group/card relative flex cursor-pointer flex-col justify-between rounded-[18px] p-4 transition-all duration-200 ${
                              isDark
                                ? 'bg-white/[0.048] ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.068] hover:ring-white/[0.15]'
                                : 'bg-white ring-1 ring-inset ring-black/[0.08] shadow-[0_1px_4px_rgba(15,23,42,0.035)] hover:shadow-[0_6px_20px_rgba(15,23,42,0.075)] hover:ring-black/[0.14]'
                            }`}
                          >
                            <div
                              className={`absolute top-3 right-3 z-10 flex items-center gap-0.5 rounded-full p-1 transition-all duration-200 ${
                                isBusy
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover/card:opacity-100 focus-within:opacity-100'
                              } ${
                                isDark
                                  ? 'bg-[#2c2c30]/95 shadow-md ring-1 ring-white/[0.12]'
                                  : 'bg-white/95 shadow-md ring-1 ring-black/[0.08]'
                              }`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                title={acc.pinned ? '取消置顶' : '置顶到小组件'}
                                onClick={() =>
                                  updateAiQuotaAccount(acc.id, { pinned: !acc.pinned })
                                }
                                className={`flex h-6.5 w-6.5 items-center justify-center rounded-full transition-colors cursor-pointer ${
                                  acc.pinned
                                    ? 'bg-[#007aff]/15 text-[#007aff]'
                                    : isDark
                                    ? 'text-white/60 hover:bg-white/[0.10] hover:text-white'
                                    : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                                }`}
                              >
                                <Pin className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="刷新"
                                onClick={() => void handleRefreshOne(acc)}
                                className={`flex h-6.5 w-6.5 items-center justify-center rounded-full transition-colors cursor-pointer ${
                                  isDark
                                    ? 'text-white/65 hover:bg-white/[0.10] hover:text-white'
                                    : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                                }`}
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
                                />
                              </button>
                              <button
                                type="button"
                                title="编辑"
                                onClick={() => setFormState(accountToForm(acc))}
                                className={`flex h-6.5 w-6.5 items-center justify-center rounded-full transition-colors cursor-pointer ${
                                  isDark
                                    ? 'text-white/65 hover:bg-white/[0.10] hover:text-white'
                                    : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1c1c1e]'
                                }`}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="删除"
                                onClick={() => {
                                  removeAiQuotaAccount(acc.id);
                                  if (detailAccountId === acc.id) setDetailAccountId(null);
                                  void syncAiQuotaBackgroundAlarm();
                                }}
                                className="flex h-6.5 w-6.5 items-center justify-center rounded-full text-[#ff453a]/75 transition-colors hover:bg-[#ff453a]/12 hover:text-[#ff453a] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div>
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3">
                                  <ProviderBrandBadge
                                    meta={meta}
                                    isDark={isDark}
                                    size="md"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate text-[14px] font-semibold tracking-tight">
                                        {acc.name}
                                      </span>
                                      {acc.pinned && (
                                        <Pin className="h-3 w-3 shrink-0 text-[#007aff]" />
                                      )}
                                    </div>
                                    <div
                                      className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${textMuted}`}
                                    >
                                      <span>
                                        {acc.authMode === 'browser'
                                          ? '登录态'
                                          : acc.authMode === 'cookie'
                                          ? 'Cookie'
                                          : 'API Key'}
                                      </span>
                                      {snap?.plan && (
                                        <>
                                          <span>·</span>
                                          <span className="truncate">{snap.plan}</span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {!snap?.error && hasPerm && primaryWin && (
                                  <div
                                    className={`shrink-0 text-right tabular-nums transition-opacity duration-200 ${
                                      isBusy ? 'opacity-0' : 'group-hover/card:opacity-0'
                                    }`}
                                  >
                                    <div className="text-[20px] font-bold tracking-[-0.03em] leading-none">
                                      {Math.round(
                                        getDisplayPercent(primaryWin.percentage, displayMode)
                                      )}
                                      <span
                                        className={`ml-0.5 text-[12px] font-medium ${textSecondary}`}
                                      >
                                        %
                                      </span>
                                    </div>
                                    <div className={`mt-1 text-[10.5px] ${textMuted}`}>
                                      {displayMode === 'remaining' ? '剩余' : '已用'}
                                    </div>
                                  </div>
                                )}
                              </div>

                              <div className="mt-4">
                                {!hasPerm && isAiQuotaExtensionEnv() ? (
                                  <div
                                    className="flex items-center justify-between gap-2 rounded-[12px] px-3 py-2.5 text-[12px]"
                                    style={{
                                      backgroundColor: isDark
                                        ? 'rgba(255, 159, 10, 0.14)'
                                        : 'rgba(255, 149, 0, 0.09)',
                                      color: isDark ? '#ffb340' : '#b45309',
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <span className="flex min-w-0 items-center gap-1.5">
                                      <ShieldCheck className="h-4 w-4 shrink-0" />
                                      <span className="truncate">需要授予该站点访问权限</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => void handleRefreshOne(acc)}
                                      className="shrink-0 rounded-full bg-[#ff9500] px-2.5 py-1 text-[11px] font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
                                    >
                                      授权
                                    </button>
                                  </div>
                                ) : snap?.error ? (
                                  <div
                                    className="flex items-center justify-between gap-2 rounded-[12px] px-3 py-2.5 text-[12px]"
                                    style={{
                                      backgroundColor: isDark
                                        ? 'rgba(255, 69, 58, 0.14)'
                                        : 'rgba(255, 59, 48, 0.08)',
                                      color: isDark ? '#ff6961' : '#dc2626',
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <span className="flex min-w-0 items-center gap-1.5">
                                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                      <span className="truncate">{snap.error}</span>
                                    </span>
                                    {meta.consoleUrl && (
                                      <a
                                        href={meta.consoleUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex shrink-0 items-center gap-1 font-medium underline underline-offset-2"
                                      >
                                        去登录
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                    )}
                                  </div>
                                ) : snap ? (
                                  <div className="space-y-3">
                                    {snap.windows.length > 0 && (
                                      <div className="space-y-2.5">
                                        {snap.windows.slice(0, 2).map((win) => {
                                          const shown = getDisplayPercent(
                                            win.percentage,
                                            displayMode
                                          );
                                          const winAccent = resolveQuotaAccentColor(
                                            meta.color,
                                            win.percentage >= 92
                                              ? 'exceeded'
                                              : win.percentage >= 75
                                              ? 'warning'
                                              : 'ok',
                                            isDark
                                          );
                                          return (
                                            <div key={win.id} className="space-y-1.5">
                                              <div className="flex items-center justify-between gap-2 text-[12px]">
                                                <span className={textSecondary}>{win.label}</span>
                                                <span className="font-medium tabular-nums">
                                                  {win.countLabel ? (
                                                    <>
                                                      <span>{win.countLabel}</span>
                                                      <span className={`ml-1 ${textMuted}`}>
                                                        ({Math.round(shown)}%)
                                                      </span>
                                                    </>
                                                  ) : (
                                                    <span>
                                                      {formatResetCountdown(win.resetsAt) ||
                                                        `${Math.round(shown)}%`}
                                                    </span>
                                                  )}
                                                </span>
                                              </div>
                                              <QuotaProgressBar
                                                percent={win.percentage}
                                                color={winAccent}
                                                trackColor={trackColor}
                                                heightClass="h-[6px]"
                                              />
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {snap.balances.length > 0 && (
                                      <div
                                        className="rounded-[13px] px-3.5 py-2.5"
                                        style={{
                                          background: isDark
                                            ? `linear-gradient(135deg, ${hexToRgba(accent, 0.12)} 0%, rgba(255,255,255,0.03) 100%)`
                                            : `linear-gradient(135deg, ${hexToRgba(accent, 0.07)} 0%, rgba(245,245,247,0.9) 100%)`,
                                        }}
                                      >
                                        <div className={`text-[11px] ${textMuted}`}>
                                          {primaryBalance?.label}
                                        </div>
                                        <div className="mt-0.5 text-[22px] font-bold tracking-[-0.03em] tabular-nums leading-tight">
                                          {primaryBalance?.amount}
                                        </div>
                                        {primaryBalance?.detail && (
                                          <div className={`mt-0.5 truncate text-[11px] ${textSecondary}`}>
                                            {primaryBalance.detail}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className={`py-3 text-[12px] ${textMuted}`}>
                                    悬停右上角点击刷新拉取实时额度
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="mt-4 flex items-center justify-between text-[11px]">
                              <span className="inline-flex items-center gap-1.5 font-medium">
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: statusMeta.dotColor }}
                                />
                                <span style={{ color: statusMeta.textColor }}>
                                  {statusMeta.label}
                                </span>
                              </span>
                              <span className={`tabular-nums ${textMuted}`}>
                                {formatQuotaUpdatedAgo(snap?.updatedAt)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </main>
          </div>

          {detailAccount && (
            <AiQuotaDetailDrawer
              account={detailAccount}
              snapshot={cache[detailAccount.id]}
              displayMode={displayMode}
              isDark={isDark}
              hasPermission={permissionMap[detailAccount.id] !== false}
              isExtension={isAiQuotaExtensionEnv()}
              isRefreshing={Boolean(refreshingIds[detailAccount.id])}
              onClose={() => setDetailAccountId(null)}
              onRefresh={() => void handleRefreshOne(detailAccount)}
              onTogglePin={() =>
                updateAiQuotaAccount(detailAccount.id, { pinned: !detailAccount.pinned })
              }
              onEdit={() => setFormState(accountToForm(detailAccount))}
              onDelete={() => {
                removeAiQuotaAccount(detailAccount.id);
                setDetailAccountId(null);
                void syncAiQuotaBackgroundAlarm();
              }}
            />
          )}

          {formState && (
            <AiQuotaAccountSheet
              formState={formState}
              isDark={isDark}
              onChange={(next) => setFormState(next)}
              onSelectProvider={(providerId) =>
                setFormState(createFormForProvider(providerId))
              }
              onImportCredentialText={(text) => {
                setFormState((prev) => (prev ? { ...prev, apiKey: text } : prev));
                showToast({ message: '已读取凭据文件，请点击保存并查询' });
              }}
              onImportCredentialError={() => {
                showToast({ message: '读取凭据文件失败，请重试' });
              }}
              onCancel={() => setFormState(null)}
              onSave={() => void handleSaveForm()}
            />
          )}
        </div>
    </MacWindowShell>
  );
};
