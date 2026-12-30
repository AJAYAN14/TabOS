import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Search, Trash2, X } from 'lucide-react';
import type { ClockData, WorldClockSlot } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { isExtensionStorageAvailable } from '../../platform/storage';
import { MacSegmentedControl, Modal } from '../ui/Modal';
import {
  findWorldClockCity,
  formatTimeZoneOffsetText,
  getZonedClockParts,
  MacClassicDial,
  resolveWorldClockSlots,
  WORLD_CLOCK_CITIES,
  type WorldClockCity,
} from '../widgets/ClockWidget';

type ClockAppTab = 'world' | 'alarm' | 'stopwatch' | 'timer';

interface StoredAlarm {
  id: string;
  hour: number;
  minute: number;
  label: string;
  enabled: boolean;
}

const ALARM_STORAGE_KEY = 'tabos_clock_alarms_v1';
const WORLD_LIST_STORAGE_KEY = 'tabos_clock_world_cities_v1';

async function readClockStoreValue<T>(key: string): Promise<T | null> {
  try {
    if (isExtensionStorageAvailable()) {
      const result = await chrome.storage.local.get(key);
      return (result?.[key] as T | undefined) ?? null;
    }
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function writeClockStoreValue<T>(key: string, value: T): Promise<void> {
  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.set({ [key]: value });
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // 忽略配额或隐私模式写入异常
  }
}

interface ClockWidgetModalProps {
  open: boolean;
  data: ClockData;
  onUpdate: (patch: Partial<ClockData>) => void;
  onClose: () => void;
}

/**
 * 简化离线世界大陆 SVG 路径（viewBox 0 0 1000 500，等距圆柱投影）
 */
const WORLD_CONTINENT_PATHS = [
  // 北美洲
  'M78,86 L128,74 L178,76 L216,96 L248,90 L264,114 L252,140 L266,158 L244,174 L228,194 L214,190 L204,212 L212,232 L226,246 L216,258 L194,248 L178,232 L162,216 L154,196 L142,174 L124,158 L108,136 L88,118 Z',
  // 格陵兰
  'M298,42 L348,36 L366,58 L352,82 L318,90 L294,74 Z',
  // 南美洲
  'M228,256 L262,262 L292,282 L308,312 L296,348 L278,376 L264,412 L248,434 L236,422 L238,388 L228,354 L214,322 L212,288 Z',
  // 欧洲
  'M444,90 L476,78 L508,82 L538,94 L548,116 L532,134 L518,144 L504,156 L486,158 L472,146 L456,148 L446,132 L454,114 Z',
  // 非洲
  'M446,168 L484,162 L524,170 L552,194 L568,224 L562,256 L546,288 L536,332 L516,356 L496,352 L486,316 L478,284 L462,264 L438,252 L428,220 L434,190 Z',
  // 亚洲
  'M538,88 L592,72 L668,70 L748,78 L818,94 L848,112 L826,138 L802,158 L788,186 L768,214 L742,228 L728,248 L704,258 L692,238 L674,234 L658,256 L642,248 L628,224 L608,212 L584,218 L564,202 L548,176 L536,148 Z',
  // 日本
  'M814,146 L828,154 L824,176 L808,182 L802,168 Z',
  // 东南亚群岛
  'M726,266 L752,272 L768,286 L744,292 Z',
  'M776,272 L806,278 L812,294 L782,290 Z',
  // 澳大利亚
  'M776,314 L824,308 L858,324 L868,358 L848,386 L806,390 L776,372 L768,342 Z',
  // 新西兰
  'M892,388 L906,394 L898,416 L884,410 Z',
  // 南极洲
  'M130,456 L300,446 L520,450 L740,444 L890,458 L920,486 L100,486 Z',
];

function projectLonLat(lon: number, lat: number): { x: number; y: number } {
  const x = ((lon + 180) / 360) * 1000;
  const y = ((90 - lat) / 180) * 500;
  return { x, y };
}

/**
 * 基于 UTC 时间与太阳赤纬估算晨昏线折线路径
 */
function buildTerminatorPath(date: Date): string {
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const dayOfYear = (date.getTime() - startOfYear.getTime()) / 86400000;
  const declinationDeg = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10));
  const declRad = (declinationDeg * Math.PI) / 180;
  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const sunLon = (12 - utcHours) * 15;

  const points: string[] = [];
  for (let lon = -180; lon <= 180; lon += 4) {
    const haRad = ((lon - sunLon) * Math.PI) / 180;
    const latRad =
      Math.abs(Math.tan(declRad)) < 1e-4
        ? 0
        : Math.atan(-Math.cos(haRad) / Math.tan(declRad));
    const latDeg = Math.max(-84, Math.min(84, (latRad * 180) / Math.PI));
    const { x, y } = projectLonLat(lon, latDeg);
    points.push(`${points.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return points.join(' ');
}

function estimateSunriseSunset(lat: number, date: Date, timeZone?: string): { sunrise: string; sunset: string } {
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const dayOfYear = (date.getTime() - startOfYear.getTime()) / 86400000;
  const declRad = ((-23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10))) * Math.PI) / 180;
  const latRad = (lat * Math.PI) / 180;
  const cosH = Math.max(-0.98, Math.min(0.98, -Math.tan(latRad) * Math.tan(declRad)));
  const halfDayHours = (Math.acos(cosH) * 180) / Math.PI / 15;
  const sr = 12 - halfDayHours;
  const ss = 12 + halfDayHours;
  const fmt = (hVal: number) => {
    const clamped = ((hVal % 24) + 24) % 24;
    const hh = Math.floor(clamped);
    const mm = Math.floor((clamped - hh) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };
  void timeZone;
  return { sunrise: fmt(sr), sunset: fmt(ss) };
}

function formatStopwatch(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const centis = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ClockWidgetModal: React.FC<ClockWidgetModalProps> = ({
  open,
  data,
  onClose,
}) => {
  const t = useT();
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();

  const [tab, setTab] = useState<ClockAppTab>('world');
  const [now, setNow] = useState(() => new Date());

  // 世界时钟列表（独立持久化，同时初始化包含当前小组件城市）
  const [worldCities, setWorldCities] = useState<WorldClockSlot[]>([]);
  const [showAddCity, setShowAddCity] = useState(false);
  const [cityQuery, setCityQuery] = useState('');

  // 闹钟状态
  const [alarms, setAlarms] = useState<StoredAlarm[]>([]);
  const [showAddAlarm, setShowAddAlarm] = useState(false);
  const [alarmHour, setAlarmHour] = useState(7);
  const [alarmMinute, setAlarmMinute] = useState(30);
  const [alarmLabel, setAlarmLabel] = useState('');

  // 秒表状态
  const [swRunning, setSwRunning] = useState(false);
  const [swElapsed, setSwElapsed] = useState(0);
  const [swLaps, setSwLaps] = useState<number[]>([]);
  const swStartRef = useRef<number>(0);

  // 计时器状态
  const [timerHours, setTimerHours] = useState(0);
  const [timerMinutes, setTimerMinutes] = useState(5);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerDurationMs, setTimerDurationMs] = useState(0);
  const [timerRemainingMs, setTimerRemainingMs] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const timerEndRef = useRef<number>(0);

  // 加载持久化世界时钟与闹钟
  useEffect(() => {
    if (!open) return;
    let active = true;
    (async () => {
      const savedWorld = await readClockStoreValue<WorldClockSlot[]>(WORLD_LIST_STORAGE_KEY);
      if (!active) return;
      if (savedWorld && savedWorld.length > 0) {
        setWorldCities(savedWorld);
      } else {
        const defaults = resolveWorldClockSlots(data, lang);
        setWorldCities(defaults);
      }
      const savedAlarms = await readClockStoreValue<StoredAlarm[]>(ALARM_STORAGE_KEY);
      if (!active) return;
      setAlarms(savedAlarms ?? []);
    })();
    return () => {
      active = false;
    };
  }, [open, data, lang]);

  useEffect(() => {
    if (!open) {
      setShowAddCity(false);
      setShowAddAlarm(false);
      setCityQuery('');
      return;
    }
    setNow(new Date());
    const id = setInterval(() => {
      if (!document.hidden) setNow(new Date());
    }, 1000);
    return () => clearInterval(id);
  }, [open]);

  // 秒表 RAF
  useEffect(() => {
    if (!swRunning) return;
    swStartRef.current = performance.now() - swElapsed;
    let raf = 0;
    const step = () => {
      setSwElapsed(performance.now() - swStartRef.current);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [swRunning]);

  // 计时器 interval
  useEffect(() => {
    if (!timerRunning) return;
    timerEndRef.current = Date.now() + timerRemainingMs;
    const id = setInterval(() => {
      const left = timerEndRef.current - Date.now();
      if (left <= 0) {
        setTimerRemainingMs(0);
        setTimerRunning(false);
      } else {
        setTimerRemainingMs(left);
      }
    }, 100);
    return () => clearInterval(id);
  }, [timerRunning]);

  const persistWorldCities = (next: WorldClockSlot[]) => {
    setWorldCities(next);
    void writeClockStoreValue(WORLD_LIST_STORAGE_KEY, next);
  };

  const persistAlarms = (next: StoredAlarm[]) => {
    setAlarms(next);
    void writeClockStoreValue(ALARM_STORAGE_KEY, next);
  };

  const filteredCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    if (!q) return WORLD_CLOCK_CITIES;
    return WORLD_CLOCK_CITIES.filter(
      (c) =>
        c.zhName.toLowerCase().includes(q) ||
        c.enName.toLowerCase().includes(q) ||
        c.zhRegion.toLowerCase().includes(q) ||
        c.enRegion.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.timeZone.toLowerCase().includes(q)
    );
  }, [cityQuery]);

  if (!open) return null;

  const isDark = systemDark;
  const terminatorPath = buildTerminatorPath(now);

  const handleAddCity = (city: WorldClockCity) => {
    if (worldCities.some((s) => s.cityId === city.id)) {
      setShowAddCity(false);
      setCityQuery('');
      return;
    }
    const next: WorldClockSlot[] = [
      ...worldCities,
      {
        cityId: city.id,
        timeZone: city.timeZone,
        cityLabel: lang === 'zh-CN' ? city.zhName : city.enName,
      },
    ];
    persistWorldCities(next);
    setShowAddCity(false);
    setCityQuery('');
  };

  const handleRemoveCity = (cityId: string) => {
    persistWorldCities(worldCities.filter((s) => s.cityId !== cityId));
  };

  const handleAddAlarm = () => {
    const next: StoredAlarm[] = [
      ...alarms,
      {
        id: `alarm-${Date.now()}`,
        hour: Math.max(0, Math.min(23, alarmHour)),
        minute: Math.max(0, Math.min(59, alarmMinute)),
        label: alarmLabel.trim() || t.clockAlarmDefaultLabel,
        enabled: true,
      },
    ];
    persistAlarms(next);
    setAlarmLabel('');
    setShowAddAlarm(false);
  };

  const handleHeaderPlus = () => {
    if (tab === 'world') {
      setShowAddCity((v) => !v);
      setCityQuery('');
    } else if (tab === 'alarm') {
      setShowAddAlarm((v) => !v);
    }
  };

  const timerProgress =
    timerDurationMs > 0 ? Math.max(0, Math.min(1, timerRemainingMs / timerDurationMs)) : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen
      maxWidthClass="max-w-[780px]"
      bodyClassName="p-0"
      headerCenter={
        <div className="w-[300px] max-w-full">
          <MacSegmentedControl<ClockAppTab>
            dark={isDark}
            value={tab}
            onChange={(nextTab) => {
              setTab(nextTab);
              setShowAddCity(false);
              setShowAddAlarm(false);
            }}
            options={[
              { id: 'world', label: t.clockTabWorld },
              { id: 'alarm', label: t.clockTabAlarm },
              { id: 'stopwatch', label: t.clockTabStopwatch },
              { id: 'timer', label: t.clockTabTimer },
            ]}
          />
        </div>
      }
      headerRight={
        tab === 'world' || tab === 'alarm' ? (
          <button
            type="button"
            onClick={handleHeaderPlus}
            title={tab === 'world' ? t.clockAddCity : t.clockAddAlarm}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition cursor-pointer ${
              isDark
                ? 'text-white/80 hover:bg-white/12'
                : 'text-[#1d1d1f]/80 hover:bg-black/8'
            }`}
          >
            <Plus className="h-4 w-4" />
          </button>
        ) : null
      }
    >
      <div className={`relative flex min-h-[470px] flex-col ${isDark ? 'bg-[#1c1c1e] text-white' : 'bg-[#f5f5f7] text-[#1c1c1e]'}`}>
        {tab === 'world' && (
          <div className="flex flex-1 flex-col">
            {/* 世界地图与实时晨昏线 */}
            <div className="relative h-[260px] w-full overflow-hidden border-b border-white/[0.08] bg-[#0a0a0c]">
              <svg
                viewBox="0 0 1000 500"
                preserveAspectRatio="xMidYMid slice"
                className="h-full w-full block"
              >
                {/* 经线 */}
                {Array.from({ length: 11 }, (_, i) => (
                  <line
                    key={`mer-${i}`}
                    x1={(i + 1) * (1000 / 12)}
                    y1="0"
                    x2={(i + 1) * (1000 / 12)}
                    y2="500"
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                  />
                ))}
                {/* 大陆 */}
                {WORLD_CONTINENT_PATHS.map((d, i) => (
                  <path key={i} d={d} fill="#3a3a3d" stroke="rgba(255,255,255,0.05)" strokeWidth="0.6" />
                ))}
                {/* 晨昏线 */}
                <path
                  d={terminatorPath}
                  fill="none"
                  stroke="rgba(255,255,255,0.38)"
                  strokeWidth="1.4"
                />
                {/* 城市坐标点 */}
                {worldCities.map((slot) => {
                  const matched = findWorldClockCity(slot);
                  if (!matched) return null;
                  const { x, y } = projectLonLat(matched.lon, matched.lat);
                  const parts = getZonedClockParts(now, slot.timeZone);
                  const hh = String(
                    timeFormat === 12 ? parts.hour24 % 12 || 12 : parts.hour24
                  ).padStart(2, '0');
                  const mm = String(parts.minute).padStart(2, '0');
                  const label = lang === 'zh-CN' ? matched.zhName : matched.enName;
                  const alignEnd = x > 760;
                  return (
                    <g key={slot.cityId}>
                      <circle cx={x} cy={y} r="6.5" fill="rgba(255,159,10,0.28)" />
                      <circle cx={x} cy={y} r="3.4" fill="#ff9f0a" />
                      <text
                        x={alignEnd ? x - 10 : x + 10}
                        y={y - 2}
                        fill="#ffffff"
                        fontSize="13"
                        fontWeight="600"
                        textAnchor={alignEnd ? 'end' : 'start'}
                      >
                        {label}
                      </text>
                      <text
                        x={alignEnd ? x - 10 : x + 10}
                        y={y + 12}
                        fill="rgba(255,255,255,0.68)"
                        fontSize="11"
                        textAnchor={alignEnd ? 'end' : 'start'}
                      >
                        {hh}:{mm}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* 城市卡片网格 */}
            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
              {worldCities.map((slot) => {
                const matched = findWorldClockCity(slot);
                const parts = getZonedClockParts(now, slot.timeZone);
                const name = matched
                  ? lang === 'zh-CN'
                    ? matched.zhName
                    : matched.enName
                  : slot.cityLabel;
                const hh = String(
                  timeFormat === 12 ? parts.hour24 % 12 || 12 : parts.hour24
                ).padStart(2, '0');
                const mm = String(parts.minute).padStart(2, '0');
                const offsetText = formatTimeZoneOffsetText(parts, {
                  today: t.clockToday,
                  tomorrow: t.clockTomorrow,
                  yesterday: t.clockYesterday,
                  offsetSame: t.clockOffsetSame,
                  offsetHours: t.clockOffsetHours,
                  offsetMinutes: t.clockOffsetMinutes,
                });
                const sun = matched
                  ? estimateSunriseSunset(matched.lat, now, slot.timeZone)
                  : null;

                return (
                  <div
                    key={slot.cityId}
                    className={`group relative flex flex-col items-center rounded-[16px] border p-3.5 text-center transition ${
                      isDark
                        ? 'border-white/[0.08] bg-[#262629]'
                        : 'border-black/[0.06] bg-white shadow-sm'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleRemoveCity(slot.cityId)}
                      className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full opacity-0 transition group-hover:opacity-100 hover:bg-black/20 cursor-pointer"
                      title={t.clockDeleteItem}
                    >
                      <X className="h-3 w-3" />
                    </button>
                    <div className="h-[88px] w-[88px]">
                      <MacClassicDial
                        dark={parts.isNight}
                        timeZone={slot.timeZone}
                        bgColor={parts.isNight ? '#000000' : '#f2f2f7'}
                        compact
                      />
                    </div>
                    <div className="mt-2.5 text-[13px] font-semibold tabular-nums">
                      {name} {hh}:{mm}
                    </div>
                    <div className={`mt-0.5 text-[11px] ${isDark ? 'text-white/58' : 'text-[#6e6e73]'}`}>
                      {offsetText}
                    </div>
                    {sun && (
                      <div className={`mt-0.5 text-[10.5px] tabular-nums ${isDark ? 'text-white/42' : 'text-[#8e8e93]'}`}>
                        {parts.isNight
                          ? `${t.clockSunrisePrefix}${sun.sunrise}`
                          : `${t.clockSunsetPrefix}${sun.sunset}`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 添加城市浮层 */}
            {showAddCity && (
              <div
                className={`absolute right-3 top-3 z-20 w-[280px] rounded-[14px] border p-2.5 shadow-2xl ${
                  isDark
                    ? 'border-white/12 bg-[#2c2c2e]/95 text-white'
                    : 'border-black/10 bg-white/95 text-[#1c1c1e]'
                }`}
              >
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-45" />
                  <input
                    type="text"
                    autoFocus
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    placeholder={t.clockSearchCityPlaceholder}
                    className={`w-full rounded-[8px] border py-1.5 pl-8 pr-2.5 text-[12px] outline-none ${
                      isDark
                        ? 'border-white/10 bg-white/[0.06] text-white placeholder:text-white/35'
                        : 'border-black/10 bg-black/[0.03] text-[#1c1c1e] placeholder:text-[#8e8e93]'
                    }`}
                  />
                </div>
                <div className="max-h-[220px] overflow-y-auto divide-y divide-white/[0.06]">
                  {filteredCities.map((city) => {
                    const exists = worldCities.some((s) => s.cityId === city.id);
                    const name = lang === 'zh-CN' ? city.zhName : city.enName;
                    const region = lang === 'zh-CN' ? city.zhRegion : city.enRegion;
                    return (
                      <button
                        key={city.id}
                        type="button"
                        onClick={() => handleAddCity(city)}
                        className={`flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[12px] cursor-pointer ${
                          isDark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-medium">{name}</span>
                          <span className="ml-1.5 opacity-55">{region}</span>
                        </span>
                        {exists && <Check className="h-3.5 w-3.5 text-[#ff9f0a]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'alarm' && (
          <div className="flex flex-1 flex-col p-5">
            {alarms.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 opacity-60">
                <div className="text-[15px] font-medium">{t.clockAlarmEmpty}</div>
                <button
                  type="button"
                  onClick={() => setShowAddAlarm(true)}
                  className="rounded-full bg-[#ff9f0a] px-4 py-1.5 text-[12.5px] font-semibold text-black cursor-pointer"
                >
                  {t.clockAddAlarm}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {alarms.map((alarm) => (
                  <div
                    key={alarm.id}
                    className={`flex items-center justify-between rounded-[16px] border p-4 ${
                      isDark
                        ? 'border-white/[0.08] bg-[#262629]'
                        : 'border-black/[0.06] bg-white shadow-sm'
                    }`}
                  >
                    <div className={alarm.enabled ? '' : 'opacity-45'}>
                      <div className="text-[32px] font-light leading-none tabular-nums">
                        {String(alarm.hour).padStart(2, '0')}:{String(alarm.minute).padStart(2, '0')}
                      </div>
                      <div className={`mt-1.5 text-[12px] ${isDark ? 'text-white/60' : 'text-[#6e6e73]'}`}>
                        {alarm.label}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          persistAlarms(
                            alarms.map((a) =>
                              a.id === alarm.id ? { ...a, enabled: !a.enabled } : a
                            )
                          )
                        }
                        className={`relative h-[26px] w-[44px] rounded-full transition cursor-pointer ${
                          alarm.enabled ? 'bg-[#ff9f0a]' : isDark ? 'bg-white/20' : 'bg-black/15'
                        }`}
                      >
                        <span
                          className={`absolute top-[3px] h-[20px] w-[20px] rounded-full bg-white shadow transition-transform ${
                            alarm.enabled ? 'left-[21px]' : 'left-[3px]'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => persistAlarms(alarms.filter((a) => a.id !== alarm.id))}
                        className="opacity-45 transition hover:opacity-100 hover:text-[#ff453a] cursor-pointer"
                        title={t.clockDeleteItem}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {showAddAlarm && (
              <div
                className={`absolute right-3 top-3 z-20 w-[260px] rounded-[14px] border p-3.5 shadow-2xl space-y-3 ${
                  isDark
                    ? 'border-white/12 bg-[#2c2c2e]/95 text-white'
                    : 'border-black/10 bg-white/95 text-[#1c1c1e]'
                }`}
              >
                <div className="text-[13px] font-semibold">{t.clockAddAlarm}</div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={alarmHour}
                    onChange={(e) => setAlarmHour(Number(e.target.value))}
                    className={`w-full rounded-[8px] border px-2.5 py-1.5 text-center text-[15px] tabular-nums outline-none ${
                      isDark ? 'border-white/10 bg-white/[0.06]' : 'border-black/10 bg-black/[0.03]'
                    }`}
                  />
                  <span className="font-bold">:</span>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={alarmMinute}
                    onChange={(e) => setAlarmMinute(Number(e.target.value))}
                    className={`w-full rounded-[8px] border px-2.5 py-1.5 text-center text-[15px] tabular-nums outline-none ${
                      isDark ? 'border-white/10 bg-white/[0.06]' : 'border-black/10 bg-black/[0.03]'
                    }`}
                  />
                </div>
                <input
                  type="text"
                  value={alarmLabel}
                  onChange={(e) => setAlarmLabel(e.target.value)}
                  placeholder={t.clockAlarmDefaultLabel}
                  className={`w-full rounded-[8px] border px-2.5 py-1.5 text-[12px] outline-none ${
                    isDark ? 'border-white/10 bg-white/[0.06]' : 'border-black/10 bg-black/[0.03]'
                  }`}
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddAlarm(false)}
                    className="rounded-[8px] px-3 py-1 text-[12px] opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    {t.clockCancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleAddAlarm}
                    className="rounded-[8px] bg-[#ff9f0a] px-3 py-1 text-[12px] font-semibold text-black cursor-pointer"
                  >
                    {t.clockSave}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'stopwatch' && (
          <div className="flex flex-1 flex-col items-center justify-center p-6">
            <div className="text-[64px] font-extralight leading-none tracking-tight tabular-nums">
              {formatStopwatch(swElapsed)}
            </div>
            <div className="mt-8 flex items-center gap-12">
              <button
                type="button"
                onClick={() => {
                  if (swRunning) {
                    setSwLaps((prev) => [swElapsed, ...prev]);
                  } else {
                    setSwElapsed(0);
                    setSwLaps([]);
                  }
                }}
                disabled={!swRunning && swElapsed === 0}
                className={`h-[72px] w-[72px] rounded-full border-2 text-[13px] font-medium transition disabled:opacity-35 cursor-pointer ${
                  isDark
                    ? 'border-[#3a3a3c] bg-[#2c2c2e] text-white'
                    : 'border-black/10 bg-white text-[#1c1c1e]'
                }`}
              >
                {swRunning ? t.clockLap : t.clockReset}
              </button>
              <button
                type="button"
                onClick={() => setSwRunning((v) => !v)}
                className={`h-[72px] w-[72px] rounded-full border-2 text-[13px] font-semibold transition cursor-pointer ${
                  swRunning
                    ? 'border-[#ff453a]/40 bg-[#ff453a]/20 text-[#ff453a]'
                    : 'border-[#30d158]/40 bg-[#30d158]/20 text-[#30d158]'
                }`}
              >
                {swRunning ? t.clockStop : t.clockStart}
              </button>
            </div>
            {swLaps.length > 0 && (
              <div className="mt-6 max-h-[140px] w-full max-w-[340px] overflow-y-auto divide-y divide-white/[0.08]">
                {swLaps.map((lap, idx) => (
                  <div
                    key={`${lap}-${idx}`}
                    className="flex items-center justify-between py-2 text-[13px] tabular-nums"
                  >
                    <span className="opacity-65">
                      {t.clockLap} {swLaps.length - idx}
                    </span>
                    <span>{formatStopwatch(lap)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'timer' && (
          <div className="flex flex-1 flex-col items-center justify-center p-6">
            {timerDurationMs === 0 ? (
              <>
                <div className="flex items-center gap-3 text-[28px] font-light tabular-nums">
                  <div className="flex flex-col items-center">
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={timerHours}
                      onChange={(e) => setTimerHours(Math.max(0, Math.min(23, Number(e.target.value))))}
                      className={`w-[76px] rounded-[12px] border py-2 text-center outline-none ${
                        isDark ? 'border-white/10 bg-[#2c2c2e]' : 'border-black/10 bg-white'
                      }`}
                    />
                    <span className="mt-1 text-[11px] opacity-55">{t.clockUnitHour}</span>
                  </div>
                  <span>:</span>
                  <div className="flex flex-col items-center">
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={timerMinutes}
                      onChange={(e) => setTimerMinutes(Math.max(0, Math.min(59, Number(e.target.value))))}
                      className={`w-[76px] rounded-[12px] border py-2 text-center outline-none ${
                        isDark ? 'border-white/10 bg-[#2c2c2e]' : 'border-black/10 bg-white'
                      }`}
                    />
                    <span className="mt-1 text-[11px] opacity-55">{t.clockUnitMin}</span>
                  </div>
                  <span>:</span>
                  <div className="flex flex-col items-center">
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={timerSeconds}
                      onChange={(e) => setTimerSeconds(Math.max(0, Math.min(59, Number(e.target.value))))}
                      className={`w-[76px] rounded-[12px] border py-2 text-center outline-none ${
                        isDark ? 'border-white/10 bg-[#2c2c2e]' : 'border-black/10 bg-white'
                      }`}
                    />
                    <span className="mt-1 text-[11px] opacity-55">{t.clockUnitSec}</span>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {[1, 5, 10, 25, 30, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setTimerHours(Math.floor(m / 60));
                        setTimerMinutes(m % 60);
                        setTimerSeconds(0);
                      }}
                      className={`rounded-full px-3 py-1 text-[12px] cursor-pointer ${
                        isDark ? 'bg-white/10 hover:bg-white/18' : 'bg-black/6 hover:bg-black/12'
                      }`}
                    >
                      {m === 60 ? `1${t.clockUnitHour}` : `${m}${t.clockUnitMin}`}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const total = (timerHours * 3600 + timerMinutes * 60 + timerSeconds) * 1000;
                    if (total <= 0) return;
                    setTimerDurationMs(total);
                    setTimerRemainingMs(total);
                    setTimerRunning(true);
                  }}
                  className="mt-7 h-[68px] w-[68px] rounded-full border-2 border-[#30d158]/40 bg-[#30d158]/20 text-[13px] font-semibold text-[#30d158] cursor-pointer"
                >
                  {t.clockStart}
                </button>
              </>
            ) : (
              <>
                <div className="relative flex h-[220px] w-[220px] items-center justify-center">
                  <svg viewBox="0 0 220 220" className="absolute inset-0 h-full w-full -rotate-90">
                    <circle
                      cx="110"
                      cy="110"
                      r="98"
                      fill="none"
                      stroke={isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'}
                      strokeWidth="8"
                    />
                    <circle
                      cx="110"
                      cy="110"
                      r="98"
                      fill="none"
                      stroke="#ff9f0a"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 98}
                      strokeDashoffset={2 * Math.PI * 98 * (1 - timerProgress)}
                    />
                  </svg>
                  <span className="text-[42px] font-light tabular-nums">
                    {formatTimer(timerRemainingMs)}
                  </span>
                </div>
                <div className="mt-7 flex items-center gap-12">
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerDurationMs(0);
                      setTimerRemainingMs(0);
                    }}
                    className={`h-[68px] w-[68px] rounded-full border-2 text-[13px] font-medium cursor-pointer ${
                      isDark
                        ? 'border-[#3a3a3c] bg-[#2c2c2e] text-white'
                        : 'border-black/10 bg-white text-[#1c1c1e]'
                    }`}
                  >
                    {t.clockCancel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (timerRemainingMs <= 0) {
                        setTimerRemainingMs(timerDurationMs);
                      }
                      setTimerRunning((v) => !v);
                    }}
                    className="h-[68px] w-[68px] rounded-full border-2 border-[#ff9f0a]/40 bg-[#ff9f0a]/20 text-[13px] font-semibold text-[#ff9f0a] cursor-pointer"
                  >
                    {timerRunning ? t.clockPause : t.clockResume}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
