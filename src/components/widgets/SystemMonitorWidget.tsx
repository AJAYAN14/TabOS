import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Battery, BatteryCharging, Cpu, Layers, MemoryStick } from 'lucide-react';
import type { SystemMonitorWidgetData } from '../../types';
import { useT } from '../../i18n';
import {
  ScreenIdContext,
  isDesktopScreenAwake,
  subscribeDesktopScreenAwake,
} from '../desktop/app/useScreenPager';
import {
  getSystemBatteryInfo,
  getSystemCpuInfo,
  getSystemMemoryInfo,
  hasOptionalPermissions,
  isExtensionEnv,
  queryBrowserTabs,
  requestOptionalPermissions,
  type SystemCpuUsageSnapshot,
} from '../../platform/browser';
import { ExtensionPermissionCard } from './BrowserWidgetShared';
import {
  getWidgetSurfaceStyle,
  MAC_RED,
  MAC_RED_DARK,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  useWidgetSurface,
} from './widgetTheme';

interface SystemMonitorWidgetProps {
  data: SystemMonitorWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
}

interface MonitorStats {
  cpuPercent: number;
  cpuCores: number;
  memPercent: number;
  memUsedGB: number;
  memTotalGB: number;
  batterySupported: boolean;
  batteryPercent: number;
  batteryCharging: boolean;
  tabCount: number;
}

interface MetricRowItem {
  key: 'cpu' | 'mem' | 'battery' | 'tabs';
  label: string;
  meta: string;
  percent: number;
  displayValue: string;
  color: string;
  icon: React.ReactNode;
}

const POLL_INTERVAL_MS = 2000;
const SMALL_ROTATE_INTERVAL_MS = 4000;
const TAB_SOFT_CAP = 40;

const PREVIEW_STATS: MonitorStats = {
  cpuPercent: 28,
  cpuCores: 12,
  memPercent: 54,
  memUsedGB: 8.6,
  memTotalGB: 16,
  batterySupported: true,
  batteryPercent: 86,
  batteryCharging: true,
  tabCount: 16,
};

function computeCpuUsagePercent(
  prev: SystemCpuUsageSnapshot[] | null,
  next: SystemCpuUsageSnapshot[]
): number | null {
  if (next.length === 0) return null;
  let deltaTotal = 0;
  let deltaIdle = 0;

  if (prev && prev.length === next.length) {
    for (let i = 0; i < next.length; i += 1) {
      deltaTotal += Math.max(0, next[i].total - prev[i].total);
      deltaIdle += Math.max(0, next[i].idle - prev[i].idle);
    }
  } else {
    for (let i = 0; i < next.length; i += 1) {
      deltaTotal += Math.max(0, next[i].total);
      deltaIdle += Math.max(0, next[i].idle);
    }
  }

  if (deltaTotal <= 0) return null;
  const pct = (1 - deltaIdle / deltaTotal) * 100;
  return Math.max(0, Math.min(100, pct));
}

function formatGigabytes(bytes: number): number {
  return bytes / (1024 * 1024 * 1024);
}

function getUsageColor(pct: number, isDark: boolean): string {
  if (pct >= 85) return isDark ? MAC_RED_DARK : MAC_RED;
  if (pct >= 65) return isDark ? '#ff9f0a' : '#ff9500';
  return isDark ? '#30d158' : '#34c759';
}

function getBatteryColor(pct: number, charging: boolean, isDark: boolean): string {
  if (charging) return isDark ? '#30d158' : '#34c759';
  if (pct <= 20) return isDark ? MAC_RED_DARK : MAC_RED;
  if (pct <= 35) return isDark ? '#ffd60a' : '#ffcc00';
  return isDark ? '#30d158' : '#34c759';
}

function getTabsColor(count: number, isDark: boolean): string {
  if (count >= 40) return isDark ? MAC_RED_DARK : MAC_RED;
  if (count >= 25) return isDark ? '#ff9f0a' : '#ff9500';
  return isDark ? '#0a84ff' : '#007aff';
}

const MetricRing: React.FC<{
  percent: number;
  color: string;
  trackColor: string;
  sizeClass: string;
  strokeWidth: number;
  icon: React.ReactNode;
}> = ({ percent, color, trackColor, sizeClass, strokeWidth, icon }) => {
  const radius = (64 - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className={`relative flex shrink-0 items-center justify-center ${sizeClass}`}>
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition: 'stroke-dashoffset 550ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease',
          }}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-[29%]">
        {icon}
      </div>
    </div>
  );
};

export const SystemMonitorWidget: React.FC<SystemMonitorWidgetProps> = ({
  data,
  widthCells = 2,
  heightCells = 1,
  preview = false,
}) => {
  const t = useT();
  const screenId = useContext(ScreenIdContext);
  const surface = useWidgetSurface();
  const isDark = surface.isDark;
  const isGlass = data?.surfaceStyle !== 'solid';
  const isSmall = widthCells <= 1 && heightCells <= 1;
  const isSmallGrid = isSmall && data?.compactStyle === 'grid';
  const isLarge = heightCells >= 2;
  const inExtension = preview || isExtensionEnv();

  const [hasPerm, setHasPerm] = useState<boolean>(preview);
  const [checkedPerm, setCheckedPerm] = useState<boolean>(preview);
  const [stats, setStats] = useState<MonitorStats>(PREVIEW_STATS);
  const [smallIndex, setSmallIndex] = useState<number>(0);

  const prevCpuUsageRef = useRef<SystemCpuUsageSnapshot[] | null>(null);

  const sampleSystem = useCallback(async () => {
    const [cpu, mem, bat, tabs] = await Promise.all([
      getSystemCpuInfo(),
      getSystemMemoryInfo(),
      getSystemBatteryInfo(),
      queryBrowserTabs('all'),
    ]);

    setStats((prev) => {
      let cpuPercent = prev.cpuPercent;
      let cpuCores = prev.cpuCores;
      if (cpu) {
        cpuCores = cpu.numOfProcessors;
        const computed = computeCpuUsagePercent(prevCpuUsageRef.current, cpu.usage);
        prevCpuUsageRef.current = cpu.usage;
        if (computed !== null) {
          cpuPercent = computed;
        }
      }

      let memPercent = prev.memPercent;
      let memUsedGB = prev.memUsedGB;
      let memTotalGB = prev.memTotalGB;
      if (mem && mem.capacity > 0) {
        const used = Math.max(0, mem.capacity - mem.availableCapacity);
        memTotalGB = formatGigabytes(mem.capacity);
        memUsedGB = formatGigabytes(used);
        memPercent = (used / mem.capacity) * 100;
      }

      const batterySupported = bat ? bat.supported : false;
      const batteryPercent = bat ? bat.percent : prev.batteryPercent;
      const batteryCharging = bat ? bat.charging : prev.batteryCharging;
      const tabCount = tabs.length;

      return {
        cpuPercent,
        cpuCores,
        memPercent,
        memUsedGB,
        memTotalGB,
        batterySupported,
        batteryPercent,
        batteryCharging,
        tabCount,
      };
    });
  }, []);

  const checkAndStart = useCallback(async () => {
    if (preview) return;
    if (!isExtensionEnv()) {
      setHasPerm(false);
      setCheckedPerm(true);
      return;
    }
    const coreGranted = await hasOptionalPermissions(['system.cpu', 'system.memory']);
    setHasPerm(coreGranted);
    setCheckedPerm(true);
    if (coreGranted) {
      await sampleSystem();
    }
  }, [preview, sampleSystem]);

  useEffect(() => {
    void checkAndStart();
  }, [checkAndStart]);

  useEffect(() => {
    if (preview || !hasPerm || !isExtensionEnv()) return;

    let timerId: number | null = null;
    let wakeDelayId: number | null = null;

    const isInactive = () => document.hidden || !isDesktopScreenAwake(screenId);

    const clearWakeDelay = () => {
      if (wakeDelayId !== null) {
        window.clearTimeout(wakeDelayId);
        wakeDelayId = null;
      }
    };

    const startPolling = () => {
      if (timerId !== null || isInactive()) return;
      timerId = window.setInterval(() => {
        if (!isInactive()) {
          void sampleSystem();
        }
      }, POLL_INTERVAL_MS);
    };

    const stopPolling = () => {
      clearWakeDelay();
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (isInactive()) {
        stopPolling();
      } else {
        void sampleSystem();
        startPolling();
      }
    };

    startPolling();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const unsubScreen = subscribeDesktopScreenAwake(screenId, (awake) => {
      if (!awake || document.hidden) {
        stopPolling();
        return;
      }
      clearWakeDelay();
      // 避开切屏弹簧滑动帧，待切屏动画停稳后再采样刷新并重启轮询
      wakeDelayId = window.setTimeout(() => {
        wakeDelayId = null;
        if (!isInactive()) {
          void sampleSystem();
          startPolling();
        }
      }, 420);
    });

    return () => {
      stopPolling();
      unsubScreen();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [preview, hasPerm, sampleSystem, screenId]);

  const handleRequestPermission = useCallback(async () => {
    const granted = await requestOptionalPermissions(['system.cpu', 'system.memory']);
    if (granted) {
      setHasPerm(true);
      prevCpuUsageRef.current = null;
      await sampleSystem();
    }
  }, [sampleSystem]);

  const trackColor = isGlass
    ? isDark
      ? 'rgba(255, 255, 255, 0.16)'
      : 'rgba(15, 23, 42, 0.10)'
    : isDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(120, 120, 128, 0.16)';
  const subTextColor = isGlass
    ? isDark
      ? 'rgba(235, 235, 245, 0.62)'
      : 'rgba(29, 29, 31, 0.58)'
    : isDark
      ? 'rgba(235, 235, 245, 0.52)'
      : 'rgba(60, 60, 67, 0.52)';
  const dividerColor = isGlass
    ? isDark
      ? 'rgba(255, 255, 255, 0.12)'
      : 'rgba(15, 23, 42, 0.08)'
    : isDark
      ? 'rgba(255, 255, 255, 0.10)'
      : 'rgba(60, 60, 67, 0.12)';
  const iconColor = isDark ? 'rgba(255, 255, 255, 0.92)' : '#1c1c1e';

  const items = useMemo<MetricRowItem[]>(() => {
    const iconSizeClass = isLarge
      ? stats.batterySupported
        ? 'h-[5.6cqh] w-[5.6cqh]'
        : 'h-[6.2cqh] w-[6.2cqh]'
      : 'h-full w-full';

    const cpuMeta =
      stats.cpuPercent >= 85
        ? t.systemMonitorLoadHigh
        : stats.cpuPercent >= 65
          ? t.systemMonitorLoadMid
          : `${stats.cpuCores} ${t.systemMonitorCoresUnit}`;

    const list: MetricRowItem[] = [
      {
        key: 'cpu',
        label: t.systemMonitorCpu,
        meta: cpuMeta,
        percent: stats.cpuPercent,
        displayValue: `${Math.round(stats.cpuPercent)}%`,
        color: getUsageColor(stats.cpuPercent, isDark),
        icon: <Cpu className={iconSizeClass} style={{ color: iconColor }} strokeWidth={2} />,
      },
      {
        key: 'mem',
        label: t.systemMonitorMemory,
        meta: `${stats.memUsedGB.toFixed(1)} / ${Math.round(stats.memTotalGB)} GB`,
        percent: stats.memPercent,
        displayValue: `${Math.round(stats.memPercent)}%`,
        color: getUsageColor(stats.memPercent, isDark),
        icon: (
          <MemoryStick className={iconSizeClass} style={{ color: iconColor }} strokeWidth={2} />
        ),
      },
    ];

    if (stats.batterySupported) {
      const batColor = getBatteryColor(stats.batteryPercent, stats.batteryCharging, isDark);
      const batMeta = stats.batteryCharging
        ? t.systemMonitorBatteryCharging
        : stats.batteryPercent <= 20
          ? t.systemMonitorBatteryLow
          : t.systemMonitorBatteryDischarging;
      list.push({
        key: 'battery',
        label: t.systemMonitorBattery,
        meta: batMeta,
        percent: stats.batteryPercent,
        displayValue: `${Math.round(stats.batteryPercent)}%`,
        color: batColor,
        icon: stats.batteryCharging ? (
          <BatteryCharging
            className={iconSizeClass}
            style={{ color: batColor }}
            strokeWidth={2}
          />
        ) : (
          <Battery className={iconSizeClass} style={{ color: iconColor }} strokeWidth={2} />
        ),
      });
    }

    const tabPercent = Math.min(100, (stats.tabCount / TAB_SOFT_CAP) * 100);
    const tabsColor = getTabsColor(stats.tabCount, isDark);
    list.push({
      key: 'tabs',
      label: t.systemMonitorTabs,
      meta: stats.tabCount >= 25 ? t.systemMonitorTabsHigh : t.systemMonitorTabsNormal,
      percent: tabPercent,
      displayValue: `${stats.tabCount}`,
      color: tabsColor,
      icon: <Layers className={iconSizeClass} style={{ color: iconColor }} strokeWidth={2} />,
    });

    return list;
  }, [iconColor, isDark, isLarge, stats, t]);

  const itemCount = items.length;
  useEffect(() => {
    if (!isSmall || isSmallGrid || itemCount <= 1 || (!preview && !hasPerm)) return;

    let timerId: number | null = null;
    let wakeDelayId: number | null = null;

    const isInactive = () => document.hidden || (!preview && !isDesktopScreenAwake(screenId));

    const clearWakeDelay = () => {
      if (wakeDelayId !== null) {
        window.clearTimeout(wakeDelayId);
        wakeDelayId = null;
      }
    };

    const startRotate = () => {
      if (timerId !== null || isInactive()) return;
      timerId = window.setInterval(() => {
        if (!isInactive()) {
          setSmallIndex((prev) => (prev + 1) % itemCount);
        }
      }, SMALL_ROTATE_INTERVAL_MS);
    };

    const stopRotate = () => {
      clearWakeDelay();
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (isInactive()) {
        stopRotate();
      } else {
        startRotate();
      }
    };

    startRotate();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const unsubScreen = preview
      ? () => {}
      : subscribeDesktopScreenAwake(screenId, (awake) => {
          if (!awake || document.hidden) {
            stopRotate();
            return;
          }
          clearWakeDelay();
          wakeDelayId = window.setTimeout(() => {
            wakeDelayId = null;
            if (!isInactive()) {
              startRotate();
            }
          }, 420);
        });

    return () => {
      stopRotate();
      unsubScreen();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasPerm, isSmall, isSmallGrid, itemCount, preview, screenId]);

  const glassBackdropStyle: React.CSSProperties | null = isGlass
    ? isDark
      ? {
          backgroundColor: 'rgba(28, 28, 30, 0.56)',
          backdropFilter: 'blur(28px) saturate(180%)',
          WebkitBackdropFilter: 'blur(28px) saturate(180%)',
          boxShadow:
            '0 14px 36px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 0 0 1px rgba(255, 255, 255, 0.12)',
          transform: 'translateZ(0)',
        }
      : {
          backgroundColor: 'rgba(255, 255, 255, 0.62)',
          backdropFilter: 'blur(28px) saturate(180%)',
          WebkitBackdropFilter: 'blur(28px) saturate(180%)',
          boxShadow:
            '0 12px 32px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 0 0 1px rgba(255, 255, 255, 0.45)',
          transform: 'translateZ(0)',
        }
    : null;

  const shellStyle: React.CSSProperties = {
    ...(isGlass ? undefined : getWidgetSurfaceStyle(surface)),
    fontFamily: MAC_SYSTEM_FONT,
    containerType: 'size',
    color: isDark ? '#ffffff' : '#1c1c1e',
  };

  const glassLayer = glassBackdropStyle ? (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 rounded-[inherit]"
      style={glassBackdropStyle}
    />
  ) : null;

  if (!inExtension) {
    return (
      <div
        className={`relative h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} select-none`}
        style={shellStyle}
      >
        {glassLayer}
        <div className="relative z-10 flex h-full w-full flex-col p-[10cqh]">
          <ExtensionPermissionCard
            title={t.systemMonitorWidget}
            desc={t.systemMonitorWebTip}
            isDark={isDark}
            compact={isSmall}
          />
        </div>
      </div>
    );
  }

  if (checkedPerm && !hasPerm) {
    return (
      <div
        className={`relative h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} select-none`}
        style={shellStyle}
      >
        {glassLayer}
        <div className="relative z-10 flex h-full w-full flex-col p-[10cqh]">
          <ExtensionPermissionCard
            title={t.systemMonitorAuthTitle}
            desc={t.systemMonitorAuthDesc}
            actionLabel={t.systemMonitorGrantBtn}
            isDark={isDark}
            compact={isSmall}
            onAction={() => {
              void handleRequestPermission();
            }}
          />
        </div>
      </div>
    );
  }

  if (isSmall) {
    if (isSmallGrid) {
      return (
        <div
          className={`relative h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} select-none`}
          style={shellStyle}
        >
          {glassLayer}
          <div className="relative z-10 grid h-full w-full grid-cols-2 grid-rows-2 place-items-center gap-x-[4cqw] gap-y-[3cqh] p-[7.5cqh]">
            {items.slice(0, 4).map((item) => (
              <div
                key={item.key}
                className="flex min-w-0 flex-col items-center justify-center gap-[2.5cqh]"
              >
                <MetricRing
                  percent={item.percent}
                  color={item.color}
                  trackColor={trackColor}
                  sizeClass="h-[28cqh] w-[28cqh]"
                  strokeWidth={7.5}
                  icon={item.icon}
                />
                <span className="text-[8.5cqh] font-medium leading-none tracking-tight tabular-nums">
                  {item.displayValue}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    const activeItem = items[smallIndex % items.length] ?? items[0];
    const isPercent = activeItem.displayValue.endsWith('%');
    const numericText = isPercent
      ? activeItem.displayValue.slice(0, -1)
      : activeItem.displayValue;
    const smallLabel = activeItem.key === 'cpu' ? 'CPU' : activeItem.label;
    return (
      <div
        className={`relative h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} select-none`}
        style={shellStyle}
      >
        {glassLayer}
        <div className="relative z-10 flex h-full w-full flex-col justify-between p-[12cqh]">
          <div className="flex items-start justify-between">
            <MetricRing
              percent={activeItem.percent}
              color={activeItem.color}
              trackColor={trackColor}
              sizeClass="h-[38cqh] w-[38cqh]"
              strokeWidth={7}
              icon={activeItem.icon}
            />
            <span
              className="pt-[1.5cqh] text-[8.5cqh] font-medium leading-none tracking-wide"
              style={{ color: subTextColor, transition: 'opacity 250ms ease' }}
            >
              {smallLabel}
            </span>
          </div>
          <div className="flex items-baseline leading-none tracking-tight tabular-nums">
            <span className="text-[24cqh] font-medium">{numericText}</span>
            {isPercent && (
              <span className="ml-[1cqh] text-[13cqh] font-normal opacity-75">%</span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (isLarge) {
    const isFewRows = items.length <= 3;
    return (
      <div
        className={`relative h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} select-none`}
        style={shellStyle}
      >
        {glassLayer}
        <div
          className={`relative z-10 flex h-full w-full flex-col justify-between px-[6.5cqw] ${
            isFewRows ? 'py-[5.5cqh]' : 'py-[4cqh]'
          }`}
        >
          {items.map((item, idx) => (
            <div key={item.key} className="flex min-h-0 flex-1 items-center gap-[4cqw]">
              <div className="flex w-[7.5cqw] shrink-0 items-center justify-center">
                {item.icon}
              </div>
              <div
                className="flex h-full min-w-0 flex-1 items-center gap-[4.5cqw]"
                style={
                  idx < items.length - 1
                    ? { borderBottom: `1px solid ${dividerColor}` }
                    : undefined
                }
              >
                <div
                  className={`flex min-w-0 flex-1 flex-col justify-center ${
                    isFewRows ? 'gap-[2.4cqh]' : 'gap-[1.8cqh]'
                  }`}
                >
                  <div className="flex min-w-0 items-baseline justify-between gap-[2cqw]">
                    <span
                      className={`truncate font-medium leading-none ${
                        isFewRows ? 'text-[4.5cqh]' : 'text-[4cqh]'
                      }`}
                    >
                      {item.label}
                    </span>
                    {item.meta && (
                      <span
                        className={`shrink-0 leading-none tabular-nums ${
                          isFewRows ? 'text-[3.3cqh]' : 'text-[3cqh]'
                        }`}
                        style={{ color: subTextColor }}
                      >
                        {item.meta}
                      </span>
                    )}
                  </div>
                  <div
                    className={`w-full overflow-hidden rounded-full ${
                      isFewRows ? 'h-[2.6cqh]' : 'h-[2.2cqh]'
                    }`}
                    style={{ backgroundColor: trackColor }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(0, Math.min(100, item.percent))}%`,
                        backgroundColor: item.color,
                        transition: 'width 550ms cubic-bezier(0.22, 1, 0.36, 1), background-color 300ms ease',
                      }}
                    />
                  </div>
                </div>

                <div
                  className={`shrink-0 text-right font-medium leading-none tabular-nums ${
                    isFewRows ? 'w-[14.5cqw] text-[5.4cqh]' : 'w-[14cqw] text-[4.8cqh]'
                  }`}
                >
                  {item.displayValue}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const isThree = items.length === 3;
  const gridColsClass =
    items.length <= 2
      ? 'grid-cols-2 gap-[4cqw]'
      : isThree
        ? 'grid-cols-3 gap-[3cqw]'
        : 'grid-cols-4 gap-[2cqw]';

  const shortMediumLabel = (item: MetricRowItem): string => {
    if (item.key === 'cpu') return 'CPU';
    return item.label;
  };

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} select-none`}
      style={shellStyle}
    >
      {glassLayer}
      <div className="relative z-10 flex h-full w-full items-center px-[5.5cqw]">
        <div className={`grid w-full items-center ${gridColsClass}`}>
          {items.map((item) => (
            <div key={item.key} className="flex min-w-0 flex-col items-center gap-[6.5cqh]">
              <MetricRing
                percent={item.percent}
                color={item.color}
                trackColor={trackColor}
                sizeClass={
                  isThree
                    ? 'aspect-square w-[min(21cqw,44cqh)]'
                    : 'aspect-square w-[min(17.5cqw,40cqh)]'
                }
                strokeWidth={isThree ? 7 : 6.5}
                icon={item.icon}
              />
              <div className="flex max-w-full items-baseline justify-center gap-[1.1cqw] whitespace-nowrap leading-none">
                <span className="text-[9.2cqh] font-medium tabular-nums">
                  {item.displayValue}
                </span>
                {isThree && (
                  <span className="text-[7.2cqh]" style={{ color: subTextColor }}>
                    {shortMediumLabel(item)}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
