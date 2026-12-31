import { getIntlLocale, isZhLang, type SupportedLang } from '../../../i18n/types';
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Cloud,
  CloudRain,
  Droplets,
  Equal,
  ExternalLink,
  Eye,
  Gauge,
  Loader2,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  TrendingUp,
  Wind,
  X,
} from 'lucide-react';
import type { WeatherSnapshot } from '../../../types';
import { useT } from '../../../i18n';
import {
  computePressureTrend,
  getSunCycleState,
  getWeatherIconKind,
  resolveWindDirectionDeg,
} from '../../../platform/weather';
import { formatDailyLabel, formatHourlyLabel, WeatherIcon } from '../../widgets/WeatherWidget';
import { MAC_SYSTEM_FONT } from '../../widgets/widgetTheme';
import { useSquircle } from '../../../hooks/useSquircle';

export type WeatherMetricPopoverKind =
  | 'conditions'
  | 'feels'
  | 'wind'
  | 'humidity'
  | 'pressure'
  | 'aqi'
  | 'precip'
  | 'sun'
  | 'uv'
  | 'visibility'
  | 'averages'
  | 'alert';

interface WeatherMetricPopoverProps {
  kind: WeatherMetricPopoverKind | null;
  anchorRect: DOMRect | null;
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
  loading?: boolean;
  onClose: () => void;
}

const POPOVER_WIDTH = 368;
const VIEWPORT_MARGIN = 16;

function parseWindScaleValue(raw?: string): number {
  if (!raw) return NaN;
  const nums = raw.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return NaN;
  if (nums.length >= 2) {
    return (Number(nums[0]) + Number(nums[1])) / 2;
  }
  return Number(nums[0]);
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  const parts = [`M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = (prev.x + curr.x) / 2;
    parts.push(
      `C${midX.toFixed(1)},${prev.y.toFixed(1)} ${midX.toFixed(1)},${curr.y.toFixed(1)} ${curr.x.toFixed(1)},${curr.y.toFixed(1)}`
    );
  }
  return parts.join(' ');
}

function formatHourShort(fxTime: string, idx: number, lang: SupportedLang, nowLabel: string): string {
  if (idx === 0) return nowLabel;
  return formatHourlyLabel(fxTime, lang);
}

function formatAlertBadgeColor(severityColor?: string): string {
  switch ((severityColor ?? '').toLowerCase()) {
    case 'red':
      return 'bg-[#ff453a]/24 text-[#ffb4ae] ring-[#ff453a]/40';
    case 'orange':
      return 'bg-[#ff9f0a]/24 text-[#ffd699] ring-[#ff9f0a]/40';
    case 'yellow':
      return 'bg-[#ffd60a]/22 text-[#fff0a6] ring-[#ffd60a]/38';
    case 'blue':
      return 'bg-[#0a84ff]/24 text-[#a6d4ff] ring-[#0a84ff]/40';
    default:
      return 'bg-white/[0.14] text-white/88 ring-white/[0.2]';
  }
}

function formatAlertTime(iso?: string): string {
  if (!iso) return '';
  const m = iso.match(/(\d{2}-\d{2})T(\d{2}:\d{2})/);
  return m ? `${m[1]} ${m[2]}` : iso.slice(0, 16).replace('T', ' ');
}

function computeNiceTicks(minVal: number, maxVal: number, count = 4): number[] {
  const safeSpan = Math.max(1, maxVal - minVal);
  const rawStep = safeSpan / count;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = niceNorm * mag;
  const start = Math.floor(minVal / step) * step;
  const end = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step * 0.1; v += step) {
    ticks.push(Math.round(v * 10) / 10);
  }
  return ticks.slice(0, 7);
}

const ConditionsChartPanel: React.FC<{
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
  highlightFeels?: boolean;
}> = ({ snapshot, lang, highlightFeels = false }) => {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const hourly = snapshot.hourly ?? [];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    return hourly
      .map((item, idx) => ({
        idx,
        item,
        temp: Number(item.temp),
        pop: Number(item.pop ?? 0),
      }))
      .filter((p) => Number.isFinite(p.temp));
  }, [hourly]);

  const popSeries = useMemo(
    () => series.map((p) => (Number.isFinite(p.pop) ? Math.max(0, Math.min(100, p.pop)) : 0)),
    [series]
  );
  const peakPop = popSeries.length > 0 ? Math.max(...popSeries) : 0;

  if (series.length < 2) {
    return (
      <div className="py-10 text-center text-[12.5px] text-white/60">
        {t.weatherConditionsNoData}
      </div>
    );
  }

  const temps = series.map((s) => s.temp);
  const rawMin = Math.min(...temps);
  const rawMax = Math.max(...temps);
  const ticks = computeNiceTicks(rawMin - 1, rawMax + 1, 4);
  const axisMin = ticks[0];
  const axisMax = ticks[ticks.length - 1];
  const span = Math.max(1, axisMax - axisMin);

  const W = 290;
  const H = 128;
  const padT = 16;
  const padB = 20;
  const usableH = H - padT - padB;

  const coords = series.map((s, i) => ({
    ...s,
    x: (i / (series.length - 1)) * W,
    y: padT + (1 - (s.temp - axisMin) / span) * usableH,
  }));

  const maxPoint = coords.reduce((a, b) => (b.temp > a.temp ? b : a), coords[0]);
  const minPoint = coords.reduce((a, b) => (b.temp < a.temp ? b : a), coords[0]);

  const lineD = buildSmoothPath(coords);
  const areaD = `${lineD} L${W},${H - padB} L0,${H - padB} Z`;
  const activePoint = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[0];

  const iconStep = Math.max(1, Math.floor((coords.length - 1) / 7));

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[30px] font-light leading-none tracking-[-0.03em] text-white tabular-nums">
              {hoverIdx !== null
                ? `${activePoint.item.temp}°`
                : highlightFeels
                ? `${snapshot.feelsLike}°`
                : `${activePoint.item.temp}°`}
            </span>
            <WeatherIcon
              kind={getWeatherIconKind(activePoint.item.icon)}
              className="h-6 w-6"
            />
          </div>
          <div className="mt-1 text-[11.5px] font-medium text-white/66 tabular-nums">
            {hoverIdx !== null
              ? `${formatHourShort(activePoint.item.fxTime, activePoint.idx, lang, t.weatherNow)} · ${activePoint.item.text}`
              : highlightFeels
              ? `${t.weatherActualTempPrefix}${snapshot.temp}° · ${t.weatherHighShort}${snapshot.tempMax}° ${t.weatherLowShort}${snapshot.tempMin}°`
              : `${t.weatherHighShort}${snapshot.tempMax}° ${t.weatherLowShort}${snapshot.tempMin}°`}
          </div>
        </div>
      </div>

      {/* 整点图标行 + 温度曲线 */}
      <div className="rounded-[14px] bg-white/[0.06] px-3 pb-2.5 pt-2 ring-1 ring-inset ring-white/[0.08]">
        <div className="mb-1 flex items-center justify-between pr-8">
          {coords.map((c, i) =>
            i % iconStep === 0 || i === coords.length - 1 ? (
              <WeatherIcon
                key={c.item.fxTime}
                kind={getWeatherIconKind(c.item.icon)}
                className="h-4 w-4 opacity-90"
              />
            ) : null
          )}
        </div>

        <div className="flex items-stretch gap-2">
          <div
            className="relative min-w-0 flex-1 select-none"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setHoverIdx(Math.round(ratio * (coords.length - 1)));
            }}
          >
            <svg viewBox={`0 0 ${W} ${H}`} className="h-[128px] w-full overflow-visible">
              <defs>
                <linearGradient id={`temp-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(100, 210, 255, 0.38)" />
                  <stop offset="55%" stopColor="rgba(255, 214, 10, 0.22)" />
                  <stop offset="100%" stopColor="rgba(100, 210, 255, 0.02)" />
                </linearGradient>
                <linearGradient id={`temp-line-${uid}`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#64d2ff" />
                  <stop offset="50%" stopColor="#ffd60a" />
                  <stop offset="100%" stopColor="#70d7ff" />
                </linearGradient>
              </defs>

              {ticks.map((tick) => {
                const y = padT + (1 - (tick - axisMin) / span) * usableH;
                return (
                  <line
                    key={tick}
                    x1="0"
                    x2={W}
                    y1={y}
                    y2={y}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="0.75"
                    strokeDasharray="2 3"
                  />
                );
              })}

              <path d={areaD} fill={`url(#temp-fill-${uid})`} />
              <path
                d={lineD}
                fill="none"
                stroke={`url(#temp-line-${uid})`}
                strokeWidth="2.2"
                strokeLinecap="round"
              />

              <text
                x={Math.max(18, Math.min(W - 18, maxPoint.x))}
                y={Math.max(10, maxPoint.y - 7)}
                textAnchor="middle"
                fill="rgba(255,255,255,0.72)"
                fontSize="9"
                fontWeight="500"
              >
                {t.weatherMaxLabel} {Math.round(maxPoint.temp)}°
              </text>
              <text
                x={Math.max(18, Math.min(W - 18, minPoint.x))}
                y={Math.min(H - 22, minPoint.y + 12)}
                textAnchor="middle"
                fill="rgba(255,255,255,0.62)"
                fontSize="9"
                fontWeight="500"
              >
                {t.weatherMinLabel} {Math.round(minPoint.temp)}°
              </text>

              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={padT}
                y2={H - padB}
                stroke="rgba(255,255,255,0.34)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="4"
                fill="#0a84ff"
                stroke="#ffffff"
                strokeWidth="1.8"
              />

              {coords.map((c, i) => {
                const show = i === 0 || i === Math.floor(coords.length / 3) || i === Math.floor((coords.length * 2) / 3) || i === coords.length - 1;
                if (!show) return null;
                return (
                  <text
                    key={`lbl-${i}`}
                    x={c.x}
                    y={H - 4}
                    textAnchor={i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle'}
                    fill="rgba(255,255,255,0.52)"
                    fontSize="9.5"
                    fontWeight="500"
                  >
                    {formatHourShort(c.item.fxTime, c.idx, lang, t.weatherNow)}
                  </text>
                );
              })}
            </svg>
          </div>

          <div className="flex w-7 shrink-0 flex-col justify-between pb-[20px] pt-[12px] text-right text-[9.5px] text-white/50 tabular-nums">
            {[...ticks].reverse().map((tick) => (
              <span key={tick}>{Math.round(tick)}°</span>
            ))}
          </div>
        </div>
      </div>

      {/* 降水概率柱状图 */}
      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="text-[12.5px] font-semibold text-white/92">{t.weatherPopTitle}</span>
          <span className="text-[11px] text-white/60 tabular-nums">
            {t.weatherPopTodayPrefix}
            {Math.round(peakPop)}%
          </span>
        </div>
        <div className="flex items-stretch gap-2 rounded-[14px] bg-white/[0.06] px-3 py-2.5 ring-1 ring-inset ring-white/[0.08]">
          <div className="flex h-[74px] flex-1 items-end gap-[3px]">
            {popSeries.map((val, i) => {
              const hPct = val > 0 ? Math.max(8, val) : 2;
              return (
                <span
                  key={i}
                  title={`${formatHourShort(series[i].item.fxTime, i, lang, t.weatherNow)}: ${Math.round(val)}%`}
                  className={`flex-1 rounded-t-[3px] transition-colors ${
                    val > 0 ? 'bg-[#55bef0]/80' : 'bg-white/[0.12]'
                  }`}
                  style={{ height: `${hPct}%` }}
                />
              );
            })}
          </div>
          <div className="flex w-7 shrink-0 flex-col justify-between text-right text-[9.5px] text-white/50 tabular-nums">
            <span>100%</span>
            <span>50%</span>
            <span>0%</span>
          </div>
        </div>
      </div>
    </div>
  );
};

const WindChartPanel: React.FC<{
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
}> = ({ snapshot, lang }) => {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const hourly = snapshot.hourly ?? [];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    return hourly
      .map((item, idx) => {
        const scaleVal = parseWindScaleValue(item.windScale);
        const speedVal = Number(item.windSpeed);
        const hasScale = Number.isFinite(scaleVal);
        const hasSpeed = Number.isFinite(speedVal);
        return {
          idx,
          item,
          value: hasSpeed ? speedVal : hasScale ? scaleVal : NaN,
          scaleVal: hasScale ? scaleVal : NaN,
          speedVal: hasSpeed ? speedVal : NaN,
          deg: resolveWindDirectionDeg(item.wind360, item.windDir),
          isSpeed: hasSpeed,
        };
      })
      .filter((p) => Number.isFinite(p.value));
  }, [hourly]);

  if (series.length < 2) {
    return (
      <div className="py-10 text-center text-[12.5px] text-white/60">
        {t.weatherConditionsNoData}
      </div>
    );
  }

  const useSpeed = series.every((s) => s.isSpeed);
  const vals = series.map((s) => (useSpeed ? s.speedVal : s.scaleVal));
  const minVal = 0;
  const maxVal = Math.max(useSpeed ? 12 : 6, Math.ceil(Math.max(...vals) * 1.25));
  const ticks = computeNiceTicks(minVal, maxVal, 4);
  const axisMax = ticks[ticks.length - 1];
  const W = 290;
  const H = 132;
  const padT = 18;
  const padB = 20;
  const usableH = H - padT - padB;

  const coords = series.map((s, i) => ({
    ...s,
    v: vals[i],
    x: (i / (series.length - 1)) * W,
    y: padT + (1 - vals[i] / Math.max(1, axisMax)) * usableH,
  }));

  const lineD = buildSmoothPath(coords);
  const areaD = `${lineD} L${W},${H - padB} L0,${H - padB} Z`;
  const active = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[0];
  const arrowStep = Math.max(1, Math.floor((coords.length - 1) / 8));

  const scaleNums = series.map((s) => s.scaleVal).filter((v) => Number.isFinite(v));
  const minScale = scaleNums.length > 0 ? Math.floor(Math.min(...scaleNums)) : null;
  const maxScale = scaleNums.length > 0 ? Math.ceil(Math.max(...scaleNums)) : null;
  const maxSpeed = useSpeed ? Math.round(Math.max(...vals)) : null;

  return (
    <div className="space-y-3.5">
      <div>
        <div className="text-[28px] font-light leading-none tracking-[-0.02em] text-white tabular-nums">
          {active.item.windScale || snapshot.windScale || '--'}
          {t.weatherWindScaleUnit}{' '}
          <span className="text-[18px] font-normal text-white/85">
            {active.item.windDir || snapshot.windDir || ''}
          </span>
        </div>
        <div className="mt-1 text-[11.5px] font-medium text-white/64 tabular-nums">
          {hoverIdx !== null
            ? `${formatHourShort(active.item.fxTime, active.idx, lang, t.weatherNow)} · ${active.item.windSpeed ?? '--'} ${t.weatherSpeedUnit}`
            : snapshot.windSpeed
            ? `${t.weatherWindSpeedLabel}：${snapshot.windSpeed} ${t.weatherSpeedUnit}`
            : '--'}
        </div>
      </div>

      <div className="rounded-[14px] bg-white/[0.06] px-3 pb-2.5 pt-2 ring-1 ring-inset ring-white/[0.08]">
        <div className="mb-1 flex items-center justify-between pr-9">
          {coords.map((c, i) =>
            i % arrowStep === 0 || i === coords.length - 1 ? (
              <ArrowUp
                key={c.item.fxTime}
                className="h-3 w-3 text-white/70"
                style={{
                  transform: c.deg !== null ? `rotate(${(c.deg + 180) % 360}deg)` : undefined,
                }}
              />
            ) : null
          )}
        </div>

        <div className="flex items-stretch gap-2">
          <div
            className="relative min-w-0 flex-1 select-none"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setHoverIdx(Math.round(ratio * (coords.length - 1)));
            }}
          >
            <svg viewBox={`0 0 ${W} ${H}`} className="h-[132px] w-full overflow-visible">
              <defs>
                <linearGradient id={`wind-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(48, 209, 88, 0.34)" />
                  <stop offset="100%" stopColor="rgba(48, 209, 88, 0.02)" />
                </linearGradient>
              </defs>

              {ticks.map((tick) => {
                const y = padT + (1 - tick / Math.max(1, axisMax)) * usableH;
                return (
                  <line
                    key={tick}
                    x1="0"
                    x2={W}
                    y1={y}
                    y2={y}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="0.75"
                    strokeDasharray="2 3"
                  />
                );
              })}

              <path d={areaD} fill={`url(#wind-fill-${uid})`} />
              <path
                d={lineD}
                fill="none"
                stroke="#30d158"
                strokeWidth="2.2"
                strokeLinecap="round"
              />

              <line
                x1={active.x}
                x2={active.x}
                y1={padT}
                y2={H - padB}
                stroke="rgba(255,255,255,0.34)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={active.x}
                cy={active.y}
                r="4"
                fill="#30d158"
                stroke="#ffffff"
                strokeWidth="1.8"
              />

              {coords.map((c, i) => {
                const show = i === 0 || i === Math.floor(coords.length / 3) || i === Math.floor((coords.length * 2) / 3) || i === coords.length - 1;
                if (!show) return null;
                return (
                  <text
                    key={`wl-${i}`}
                    x={c.x}
                    y={H - 4}
                    textAnchor={i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle'}
                    fill="rgba(255,255,255,0.52)"
                    fontSize="9.5"
                  >
                    {formatHourShort(c.item.fxTime, c.idx, lang, t.weatherNow)}
                  </text>
                );
              })}
            </svg>
          </div>
          <div className="flex w-8 shrink-0 flex-col justify-between pb-[20px] pt-[14px] text-right text-[9.5px] text-white/50 tabular-nums">
            {[...ticks].reverse().map((tick) => (
              <span key={tick}>
                {Math.round(tick)}
                {useSpeed ? '' : t.weatherWindScaleUnit}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <div className="text-[12.5px] font-semibold text-white/92">{t.weatherDailySummary}</div>
        <p className="text-[12px] leading-relaxed text-white/74 tabular-nums">
          {t.weatherWindSummaryPrefix}
          {minScale !== null && maxScale !== null
            ? minScale === maxScale
              ? `${minScale}${t.weatherWindScaleUnit}`
              : `${minScale}–${maxScale}${t.weatherWindScaleUnit}`
            : '--'}
          {maxSpeed !== null
            ? `${t.weatherWindSpeedRangeMid}${maxSpeed} ${t.weatherSpeedUnit}`
            : ''}
          {lang === 'zh-CN' ? '。' : '.'}
        </p>
      </div>
    </div>
  );
};

const HumidityChartPanel: React.FC<{
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
}> = ({ snapshot, lang }) => {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const hourly = snapshot.hourly ?? [];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    return hourly
      .map((item, idx) => ({
        idx,
        item,
        humidity: Number(item.humidity),
        dew: item.dew !== undefined ? Number(item.dew) : NaN,
      }))
      .filter((p) => Number.isFinite(p.humidity));
  }, [hourly]);

  if (series.length < 2) {
    return (
      <div className="py-10 text-center text-[12.5px] text-white/60">
        {t.weatherConditionsNoData}
      </div>
    );
  }

  const W = 290;
  const H = 132;
  const padT = 18;
  const padB = 20;
  const usableH = H - padT - padB;
  const coords = series.map((s, i) => ({
    ...s,
    x: (i / (series.length - 1)) * W,
    y: padT + (1 - Math.max(0, Math.min(100, s.humidity)) / 100) * usableH,
  }));

  const lineD = buildSmoothPath(coords);
  const areaD = `${lineD} L${W},${H - padB} L0,${H - padB} Z`;
  const active = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[0];

  const avgHum = Math.round(series.reduce((sum, s) => sum + s.humidity, 0) / series.length);
  const dews = series.map((s) => s.dew).filter((v) => Number.isFinite(v));
  const minDew = dews.length > 0 ? Math.round(Math.min(...dews)) : null;
  const maxDew = dews.length > 0 ? Math.round(Math.max(...dews)) : null;
  const labelStep = Math.max(1, Math.floor((coords.length - 1) / 4));

  return (
    <div className="space-y-3.5">
      <div>
        <div className="text-[30px] font-light leading-none tracking-[-0.03em] text-white tabular-nums">
          {Math.round(active.humidity)}%
        </div>
        <div className="mt-1 text-[11.5px] font-medium text-white/66 tabular-nums">
          {hoverIdx !== null ? `${formatHourShort(active.item.fxTime, active.idx, lang, t.weatherNow)} · ` : ''}
          {t.weatherDewPointLabel}
          {Number.isFinite(active.dew) ? `${Math.round(active.dew)}°` : snapshot.dew ? `${snapshot.dew}°` : '--'}
        </div>
      </div>

      <div className="rounded-[14px] bg-white/[0.06] px-3 pb-2.5 pt-2 ring-1 ring-inset ring-white/[0.08]">
        <div className="mb-1 flex items-center justify-between pr-8 text-[10px] text-white/62 tabular-nums">
          {coords.map((c, i) =>
            i % labelStep === 0 || i === coords.length - 1 ? (
              <span key={c.item.fxTime}>{Math.round(c.humidity)}%</span>
            ) : null
          )}
        </div>
        <div className="flex items-stretch gap-2">
          <div
            className="relative min-w-0 flex-1 select-none"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setHoverIdx(Math.round(ratio * (coords.length - 1)));
            }}
          >
            <svg viewBox={`0 0 ${W} ${H}`} className="h-[132px] w-full overflow-visible">
              <defs>
                <linearGradient id={`hum-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(100, 210, 255, 0.36)" />
                  <stop offset="100%" stopColor="rgba(90, 200, 250, 0.03)" />
                </linearGradient>
              </defs>
              {[0, 25, 50, 75, 100].map((tick) => {
                const y = padT + (1 - tick / 100) * usableH;
                return (
                  <line
                    key={tick}
                    x1="0"
                    x2={W}
                    y1={y}
                    y2={y}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="0.75"
                    strokeDasharray="2 3"
                  />
                );
              })}
              <path d={areaD} fill={`url(#hum-fill-${uid})`} />
              <path
                d={lineD}
                fill="none"
                stroke="#64d2ff"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <line
                x1={active.x}
                x2={active.x}
                y1={padT}
                y2={H - padB}
                stroke="rgba(255,255,255,0.34)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={active.x}
                cy={active.y}
                r="4"
                fill="#64d2ff"
                stroke="#ffffff"
                strokeWidth="1.8"
              />
              {coords.map((c, i) => {
                const show = i === 0 || i === Math.floor(coords.length / 3) || i === Math.floor((coords.length * 2) / 3) || i === coords.length - 1;
                if (!show) return null;
                return (
                  <text
                    key={`hl-${i}`}
                    x={c.x}
                    y={H - 4}
                    textAnchor={i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle'}
                    fill="rgba(255,255,255,0.52)"
                    fontSize="9.5"
                  >
                    {formatHourShort(c.item.fxTime, c.idx, lang, t.weatherNow)}
                  </text>
                );
              })}
            </svg>
          </div>
          <div className="flex w-7 shrink-0 flex-col justify-between pb-[20px] pt-[14px] text-right text-[9.5px] text-white/50 tabular-nums">
            <span>100%</span>
            <span>50%</span>
            <span>0%</span>
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <div className="text-[12.5px] font-semibold text-white/92">{t.weatherDailySummary}</div>
        <p className="text-[12px] leading-relaxed text-white/74 tabular-nums">
          {t.weatherHumiditySummaryPrefix}
          {avgHum}%
          {minDew !== null && maxDew !== null
            ? `${t.weatherHumidityDewRangeMid}${minDew}°–${maxDew}°`
            : ''}
          {lang === 'zh-CN' ? '。' : '.'}
        </p>
      </div>
    </div>
  );
};

const PressureChartPanel: React.FC<{
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
}> = ({ snapshot, lang }) => {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const hourly = snapshot.hourly ?? [];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    return hourly
      .map((item, idx) => ({
        idx,
        item,
        pressure: Number(item.pressure),
      }))
      .filter((p) => Number.isFinite(p.pressure));
  }, [hourly]);

  const trend = computePressureTrend(hourly);
  const trendLabel =
    trend === 'rising'
      ? t.weatherPressureRising
      : trend === 'falling'
      ? t.weatherPressureFalling
      : t.weatherPressureSteady;

  if (series.length < 2) {
    return (
      <div className="py-10 text-center text-[12.5px] text-white/60">
        {t.weatherConditionsNoData}
      </div>
    );
  }

  const vals = series.map((s) => s.pressure);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const ticks = computeNiceTicks(minVal - 2, maxVal + 2, 4);
  const axisMin = ticks[0];
  const axisMax = ticks[ticks.length - 1];
  const span = Math.max(1, axisMax - axisMin);

  const W = 290;
  const H = 132;
  const padT = 18;
  const padB = 20;
  const usableH = H - padT - padB;
  const coords = series.map((s, i) => ({
    ...s,
    x: (i / (series.length - 1)) * W,
    y: padT + (1 - (s.pressure - axisMin) / span) * usableH,
  }));

  const lineD = buildSmoothPath(coords);
  const areaD = `${lineD} L${W},${H - padB} L0,${H - padB} Z`;
  const active = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[0];
  const step = Math.max(1, Math.floor((coords.length - 1) / 6));

  return (
    <div className="space-y-3.5">
      <div>
        <div className="text-[28px] font-light leading-none tracking-[-0.02em] text-white tabular-nums">
          {Math.round(active.pressure).toLocaleString(getIntlLocale(lang))}{' '}
          <span className="text-[16px] font-normal text-white/82">
            {t.weatherPressureHpaUnit}
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-[11.5px] font-medium text-white/66">
          {trend === 'rising' ? (
            <ArrowUpRight className="h-3.5 w-3.5 text-white/80" />
          ) : trend === 'falling' ? (
            <ArrowDownRight className="h-3.5 w-3.5 text-white/80" />
          ) : (
            <Equal className="h-3.5 w-3.5 text-white/80" />
          )}
          <span>
            {hoverIdx !== null
              ? `${formatHourShort(active.item.fxTime, active.idx, lang, t.weatherNow)} · ${trendLabel}`
              : trendLabel}
          </span>
        </div>
      </div>

      <div className="rounded-[14px] bg-white/[0.06] px-3 pb-2.5 pt-2 ring-1 ring-inset ring-white/[0.08]">
        <div className="mb-1 flex items-center justify-between pr-9 text-white/62">
          {coords.map((c, i) => {
            if (!(i % step === 0 || i === coords.length - 1)) return null;
            const prev = coords[Math.max(0, i - 1)].pressure;
            const diff = c.pressure - prev;
            if (diff >= 0.8) return <ArrowUpRight key={c.item.fxTime} className="h-3 w-3" />;
            if (diff <= -0.8) return <ArrowDownRight key={c.item.fxTime} className="h-3 w-3" />;
            return <Equal key={c.item.fxTime} className="h-3 w-3" />;
          })}
        </div>
        <div className="flex items-stretch gap-2">
          <div
            className="relative min-w-0 flex-1 select-none"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setHoverIdx(Math.round(ratio * (coords.length - 1)));
            }}
          >
            <svg viewBox={`0 0 ${W} ${H}`} className="h-[132px] w-full overflow-visible">
              <defs>
                <linearGradient id={`prs-fill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(191, 90, 242, 0.36)" />
                  <stop offset="100%" stopColor="rgba(191, 90, 242, 0.03)" />
                </linearGradient>
              </defs>
              {ticks.map((tick) => {
                const y = padT + (1 - (tick - axisMin) / span) * usableH;
                return (
                  <line
                    key={tick}
                    x1="0"
                    x2={W}
                    y1={y}
                    y2={y}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="0.75"
                    strokeDasharray="2 3"
                  />
                );
              })}
              <path d={areaD} fill={`url(#prs-fill-${uid})`} />
              <path
                d={lineD}
                fill="none"
                stroke="#bf5af2"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <line
                x1={active.x}
                x2={active.x}
                y1={padT}
                y2={H - padB}
                stroke="rgba(255,255,255,0.34)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={active.x}
                cy={active.y}
                r="4"
                fill="#bf5af2"
                stroke="#ffffff"
                strokeWidth="1.8"
              />
              {coords.map((c, i) => {
                const show = i === 0 || i === Math.floor(coords.length / 3) || i === Math.floor((coords.length * 2) / 3) || i === coords.length - 1;
                if (!show) return null;
                return (
                  <text
                    key={`pl-${i}`}
                    x={c.x}
                    y={H - 4}
                    textAnchor={i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle'}
                    fill="rgba(255,255,255,0.52)"
                    fontSize="9.5"
                  >
                    {formatHourShort(c.item.fxTime, c.idx, lang, t.weatherNow)}
                  </text>
                );
              })}
            </svg>
          </div>
          <div className="flex w-9 shrink-0 flex-col justify-between pb-[20px] pt-[14px] text-right text-[9.5px] text-white/50 tabular-nums">
            {[...ticks].reverse().map((tick) => (
              <span key={tick}>{Math.round(tick)}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="space-y-1">
          <div className="text-[12.5px] font-semibold text-white/92">{t.weatherDailySummary}</div>
          <p className="text-[12px] leading-relaxed text-white/74 tabular-nums">
            {t.weatherPressureSummaryPrefix}
            {Math.round(Number(snapshot.pressure || active.pressure)).toLocaleString(getIntlLocale(lang))}{' '}
            {t.weatherPressureHpaUnit}
            {t.weatherPressureRangeMid}
            {Math.round(minVal).toLocaleString(getIntlLocale(lang))}–
            {Math.round(maxVal).toLocaleString(getIntlLocale(lang))} {t.weatherPressureHpaUnit}
            {isZhLang(lang) ? '。' : '.'}
          </p>
        </div>
        <div className="space-y-1 border-t border-white/[0.10] pt-2">
          <div className="text-[12px] font-semibold text-white/88">{t.weatherAboutPressure}</div>
          <p className="text-[11.5px] leading-relaxed text-white/64">
            {t.weatherAboutPressureDesc}
          </p>
        </div>
      </div>
    </div>
  );
};

const AqiDetailPanel: React.FC<{
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
}> = ({ snapshot, lang }) => {
  const t = useT();
  const aqiNum = Number(snapshot.aqi);
  const pct = Number.isFinite(aqiNum) ? Math.max(2, Math.min(98, (aqiNum / 300) * 100)) : 0;
  const advice = !Number.isFinite(aqiNum)
    ? t.weatherAqiAdviceGood
    : aqiNum <= 50
    ? t.weatherAqiAdviceGood
    : aqiNum <= 100
    ? t.weatherAqiAdviceModerate
    : t.weatherAqiAdviceUnhealthy;

  const p = snapshot.aqiPollutants;
  const rows: Array<{ code: string; name: string; value?: string; unit: string }> = [
    { code: 'CO', name: t.weatherPollutantCo, value: p?.co, unit: 'mg/m³' },
    { code: 'NO₂', name: t.weatherPollutantNo2, value: p?.no2, unit: 'µg/m³' },
    { code: 'SO₂', name: t.weatherPollutantSo2, value: p?.so2, unit: 'µg/m³' },
    { code: 'PM₁₀', name: t.weatherPollutantPm10, value: p?.pm10, unit: 'µg/m³' },
    { code: 'PM₂.₅', name: t.weatherPollutantPm25, value: p?.pm2p5, unit: 'µg/m³' },
    { code: 'O₃', name: t.weatherPollutantO3, value: p?.o3, unit: 'µg/m³' },
  ].filter((r) => Boolean(r.value !== undefined && r.value !== ''));

  return (
    <div className="space-y-3.5">
      <div>
        <div className="flex items-baseline gap-2">
          <span className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
            {snapshot.aqi ?? '--'}
          </span>
          {snapshot.aqiCategory && (
            <span className="text-[15px] font-semibold text-white/92">{snapshot.aqiCategory}</span>
          )}
        </div>
        <div className="mt-1 text-[11px] font-medium text-white/60">{t.weatherAqiStandard}</div>
        <p className="mt-2 text-[11.5px] text-white/80 tabular-nums">
          {t.weatherAqiDescPrefix}
          {snapshot.aqi}
          {snapshot.aqiPrimary ? ` · ${t.weatherAqiPrimaryLabel}${snapshot.aqiPrimary}` : ''}
          {lang === 'zh-CN' ? '。' : '.'}
        </p>
        <div
          className="relative mt-2 h-[5px] w-full rounded-full"
          style={{
            background:
              'linear-gradient(90deg, #5fd35f 0%, #ffd60a 24%, #ff9f0a 48%, #ff453a 70%, #bf5af2 88%, #8e243e 100%)',
          }}
        >
          <span
            className="absolute top-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.48)]"
            style={{ left: `${pct}%` }}
          />
        </div>
      </div>

      <div className="space-y-1 border-t border-white/[0.10] pt-2.5">
        <div className="text-[12px] font-semibold text-white/90">{t.weatherDailySummary}</div>
        <p className="text-[12px] leading-relaxed text-white/76">{advice}</p>
      </div>

      {rows.length > 0 && (
        <div className="space-y-1.5 border-t border-white/[0.10] pt-2.5">
          <div className="text-[12px] font-semibold text-white/90">
            {t.weatherAqiPollutantsTitle}
          </div>
          <div className="divide-y divide-white/[0.08] rounded-[12px] bg-white/[0.05] px-3 ring-1 ring-inset ring-white/[0.08]">
            {rows.map((r) => (
              <div
                key={r.code}
                className="flex items-center justify-between py-2 text-[12px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-10 shrink-0 font-semibold text-white/88 tabular-nums">
                    {r.code}
                  </span>
                  <span className="truncate text-white/64">{r.name}</span>
                </div>
                <span className="shrink-0 font-medium text-white/90 tabular-nums">
                  {r.value} {r.unit}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="text-[10.5px] text-white/48">{t.weatherAqiSource}</div>
    </div>
  );
};

const PrecipDetailPanel: React.FC<{
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
}> = ({ snapshot, lang }) => {
  const t = useT();
  const hourly = snapshot.hourly ?? [];
  const items = hourly.map((h, idx) => ({
    idx,
    fxTime: h.fxTime,
    precip: Number(h.precip ?? 0),
    pop: Number(h.pop ?? 0),
  }));
  const maxPrecip = Math.max(1, ...items.map((i) => (Number.isFinite(i.precip) ? i.precip : 0)));
  const todayVal = snapshot.precip !== undefined ? Number(snapshot.precip) : 0;
  const peakPop = items.length > 0 ? Math.max(...items.map((i) => (Number.isFinite(i.pop) ? i.pop : 0))) : 0;

  return (
    <div className="space-y-4">
      <div>
        <div className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
          {Number.isFinite(todayVal)
            ? todayVal % 1 === 0
              ? todayVal.toFixed(0)
              : todayVal.toFixed(1)
            : '0'}{' '}
          <span className="text-[16px] font-medium text-white/86">{t.weatherPrecipUnit}</span>
        </div>
        <div className="mt-1 text-[11.5px] font-medium text-white/64">
          {t.weatherPrecipTodayTotal}
        </div>
      </div>

      {items.length >= 2 ? (
        <>
          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-white/90">
              {t.weatherPrecipHourlyTitle}
            </div>
            <div className="flex items-stretch gap-2 rounded-[14px] bg-white/[0.06] px-3 py-2.5 ring-1 ring-inset ring-white/[0.08]">
              <div className="flex h-[82px] flex-1 items-end gap-[3px]">
                {items.map((it) => {
                  const val = Number.isFinite(it.precip) ? Math.max(0, it.precip) : 0;
                  const hPct = val > 0 ? Math.max(10, Math.round((val / maxPrecip) * 100)) : 2;
                  return (
                    <span
                      key={it.fxTime}
                      title={`${formatHourShort(it.fxTime, it.idx, lang, t.weatherNow)}: ${val} ${t.weatherPrecipUnit}`}
                      className={`flex-1 rounded-t-[3px] ${val > 0 ? 'bg-[#55bef0]' : 'bg-white/[0.12]'}`}
                      style={{ height: `${hPct}%` }}
                    />
                  );
                })}
              </div>
              <div className="flex w-9 shrink-0 flex-col justify-between text-right text-[9.5px] text-white/50 tabular-nums">
                <span>{maxPrecip.toFixed(0)}</span>
                <span>{(maxPrecip / 2).toFixed(1)}</span>
                <span>0</span>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-[12px] font-semibold text-white/90">{t.weatherPopTitle}</span>
              <span className="text-[11px] text-white/60 tabular-nums">
                {t.weatherPopTodayPrefix}
                {Math.round(peakPop)}%
              </span>
            </div>
            <div className="flex items-stretch gap-2 rounded-[14px] bg-white/[0.06] px-3 py-2.5 ring-1 ring-inset ring-white/[0.08]">
              <div className="flex h-[74px] flex-1 items-end gap-[3px]">
                {items.map((it) => {
                  const val = Number.isFinite(it.pop) ? Math.max(0, Math.min(100, it.pop)) : 0;
                  const hPct = val > 0 ? Math.max(8, val) : 2;
                  return (
                    <span
                      key={it.fxTime}
                      title={`${formatHourShort(it.fxTime, it.idx, lang, t.weatherNow)}: ${Math.round(val)}%`}
                      className={`flex-1 rounded-t-[3px] ${val > 0 ? 'bg-[#55bef0]/80' : 'bg-white/[0.12]'}`}
                      style={{ height: `${hPct}%` }}
                    />
                  );
                })}
              </div>
              <div className="flex w-7 shrink-0 flex-col justify-between text-right text-[9.5px] text-white/50 tabular-nums">
                <span>100%</span>
                <span>50%</span>
                <span>0%</span>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="py-6 text-center text-[12px] text-white/60">
          {t.weatherConditionsNoData}
        </div>
      )}
    </div>
  );
};

function parseHmToMin(hm?: string): number | null {
  if (!hm) return null;
  const m = hm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

const SunDetailPanel: React.FC<{ snapshot: WeatherSnapshot }> = ({ snapshot }) => {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const sunCycle = getSunCycleState(
    snapshot.sunrise,
    snapshot.sunset,
    snapshot.daily?.[1]?.sunrise
  );
  const riseMin = parseHmToMin(snapshot.sunrise);
  const setMin = parseHmToMin(snapshot.sunset);
  const daylightMin =
    riseMin !== null && setMin !== null && setMin > riseMin ? setMin - riseMin : null;
  const daylightStr =
    daylightMin !== null
      ? `${Math.floor(daylightMin / 60)}${t.weatherSunHourUnit}${daylightMin % 60}${t.weatherSunMinuteUnit}`
      : '--';

  const isNextSunrise = sunCycle?.nextEvent === 'sunrise';
  const mainTime = isNextSunrise
    ? snapshot.daily?.[1]?.sunrise || snapshot.sunrise || '--:--'
    : snapshot.sunset || '--:--';
  const mainSub = isNextSunrise ? t.weatherSunTomorrowSunrise : t.weatherSunTodaySunset;

  const pathD = useMemo(() => {
    const w = 288;
    const horizonY = 58;
    const amp = 42;
    const pts: string[] = [];
    for (let i = 0; i <= 48; i += 1) {
      const u = i / 48;
      const x = (u * w).toFixed(1);
      const y = (horizonY - amp * Math.sin((u - 0.25) * 2 * Math.PI)).toFixed(1);
      pts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
    }
    return pts.join(' ');
  }, []);

  const dotX = sunCycle ? sunCycle.curveU * 288 : 144;
  const dotY = sunCycle ? 58 - 42 * Math.sin((sunCycle.curveU - 0.25) * 2 * Math.PI) : 58;

  return (
    <div className="space-y-3.5">
      <div>
        <div className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
          {mainTime}
        </div>
        <div className="mt-1 text-[11.5px] font-medium text-white/66">{mainSub}</div>
      </div>

      <div className="rounded-[14px] bg-white/[0.06] px-3 py-3 ring-1 ring-inset ring-white/[0.08]">
        <svg viewBox="0 0 288 110" className="h-[112px] w-full overflow-visible">
          <defs>
            <clipPath id={`sun-d-${uid}`}>
              <rect x="0" y="0" width="288" height="58" />
            </clipPath>
            <clipPath id={`sun-n-${uid}`}>
              <rect x="0" y="58" width="288" height="52" />
            </clipPath>
          </defs>
          <line x1="0" y1="58" x2="288" y2="58" stroke="rgba(255,255,255,0.34)" strokeWidth="1" />
          <path
            d={pathD}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="2.4"
            clipPath={`url(#sun-n-${uid})`}
          />
          <path
            d={pathD}
            fill="none"
            stroke="rgba(255,255,255,0.88)"
            strokeWidth="2.6"
            clipPath={`url(#sun-d-${uid})`}
          />
          {sunCycle && (
            <circle
              cx={dotX}
              cy={dotY}
              r="5.5"
              fill={sunCycle.isDaytime ? '#ffd60a' : '#dbeafe'}
              stroke="#ffffff"
              strokeWidth="2"
            />
          )}
          <text x="0" y="106" fill="rgba(255,255,255,0.5)" fontSize="9.5">
            0时
          </text>
          <text x="72" y="106" textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="9.5">
            6时
          </text>
          <text x="144" y="106" textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="9.5">
            12时
          </text>
          <text x="216" y="106" textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="9.5">
            18时
          </text>
        </svg>
      </div>

      <div className="divide-y divide-white/[0.09] rounded-[12px] bg-white/[0.05] px-3 text-[12.5px] ring-1 ring-inset ring-white/[0.08]">
        <div className="flex items-center justify-between py-2.5">
          <span className="text-white/75">{t.weatherSunTodaySunrise}</span>
          <span className="font-medium text-white tabular-nums">{snapshot.sunrise || '--:--'}</span>
        </div>
        <div className="flex items-center justify-between py-2.5">
          <span className="text-white/75">{t.weatherSunTodaySunset}</span>
          <span className="font-medium text-white tabular-nums">{snapshot.sunset || '--:--'}</span>
        </div>
        {snapshot.daily?.[1]?.sunrise && (
          <div className="flex items-center justify-between py-2.5">
            <span className="text-white/75">{t.weatherSunTomorrowSunrise}</span>
            <span className="font-medium text-white tabular-nums">
              {snapshot.daily[1].sunrise}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between py-2.5">
          <span className="text-white/75">{t.weatherSunDaylightTotal}</span>
          <span className="font-medium text-white tabular-nums">{daylightStr}</span>
        </div>
      </div>
    </div>
  );
};

const UvDetailPanel: React.FC<{
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
}> = ({ snapshot, lang }) => {
  const t = useT();
  const uvNum = snapshot.uvIndex ? Number(snapshot.uvIndex) : NaN;
  const pct = Number.isFinite(uvNum) ? Math.max(2, Math.min(98, (uvNum / 11) * 100)) : 0;
  const level = !Number.isFinite(uvNum)
    ? '--'
    : uvNum <= 2
    ? t.weatherUvLow
    : uvNum <= 5
    ? t.weatherUvModerate
    : uvNum <= 7
    ? t.weatherUvHigh
    : uvNum <= 10
    ? t.weatherUvVeryHigh
    : t.weatherUvExtreme;
  const tip = Number.isFinite(uvNum) && uvNum > 2 ? t.weatherUvProtectTip : t.weatherUvLowTip;

  const daily = (snapshot.daily ?? []).filter((d) => Number.isFinite(Number(d.uvIndex)));

  return (
    <div className="space-y-3.5">
      <div>
        <div className="flex items-baseline gap-2">
          <span className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
            {snapshot.uvIndex ?? '--'}
          </span>
          <span className="text-[15px] font-semibold text-white/92">{level}</span>
        </div>
        <div className="mt-1 text-[11px] font-medium text-white/60">{t.weatherUvScaleLabel}</div>
        <div
          className="relative mt-2.5 h-[5px] w-full rounded-full"
          style={{
            background:
              'linear-gradient(90deg, #5fd35f 0%, #ffd60a 32%, #ff9f0a 58%, #ff453a 80%, #bf5af2 100%)',
          }}
        >
          <span
            className="absolute top-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.48)]"
            style={{ left: `${pct}%` }}
          />
        </div>
        <p className="mt-2 text-[12px] text-white/80">{tip}</p>
      </div>

      {daily.length > 0 && (
        <div className="space-y-2 border-t border-white/[0.10] pt-2.5">
          <div className="text-[12px] font-semibold text-white/90">{t.weatherUvDailyTitle}</div>
          <div className="flex h-[112px] items-end gap-2 rounded-[14px] bg-white/[0.06] px-3 pb-2.5 pt-4 ring-1 ring-inset ring-white/[0.08]">
            {daily.map((d, idx) => {
              const v = Math.max(0, Number(d.uvIndex));
              const hPct = Math.max(8, Math.min(100, Math.round((v / 11) * 100)));
              const barColor =
                v <= 2
                  ? 'bg-[#5fd35f]'
                  : v <= 5
                  ? 'bg-[#ffd60a]'
                  : v <= 7
                  ? 'bg-[#ff9f0a]'
                  : v <= 10
                  ? 'bg-[#ff453a]'
                  : 'bg-[#bf5af2]';
              return (
                <div key={d.fxDate || idx} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] font-medium text-white/78 tabular-nums">{v}</span>
                  <div className="flex h-[62px] w-full items-end justify-center">
                    <span className={`w-full max-w-[20px] rounded-t-[4px] ${barColor}`} style={{ height: `${hPct}%` }} />
                  </div>
                  <span className="whitespace-nowrap text-[10px] text-white/58">
                    {formatDailyLabel(d.fxDate, idx, lang, t.weatherToday)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const VisibilityDetailPanel: React.FC<{ snapshot: WeatherSnapshot }> = ({ snapshot }) => {
  const t = useT();
  const visNum = snapshot.vis ? Number(snapshot.vis) : NaN;
  const pct = Number.isFinite(visNum) ? Math.max(4, Math.min(98, (visNum / 30) * 100)) : 0;
  const level = !Number.isFinite(visNum)
    ? '--'
    : visNum >= 16
    ? t.weatherVisLevelPerfect
    : visNum >= 8
    ? t.weatherVisLevelGood
    : visNum >= 3
    ? t.weatherVisLevelFair
    : t.weatherVisLevelPoor;
  const note = !Number.isFinite(visNum)
    ? t.weatherVisibilityGood
    : visNum >= 16
    ? t.weatherVisibilityPerfect
    : visNum >= 8
    ? t.weatherVisibilityGood
    : t.weatherVisibilityPoor;

  return (
    <div className="space-y-3.5">
      <div>
        <div className="text-[30px] font-medium leading-none tracking-[-0.02em] text-white tabular-nums">
          {snapshot.vis ?? '--'}{' '}
          <span className="text-[16px] font-medium text-white/86">{t.weatherVisibilityUnit}</span>
        </div>
        <div className="mt-1 text-[12px] font-semibold text-white/88">{level}</div>
      </div>

      <div className="rounded-[14px] bg-white/[0.06] px-3 py-3 ring-1 ring-inset ring-white/[0.08]">
        <div className="mb-1.5 text-[11px] text-white/60">{t.weatherVisScaleRange}</div>
        <div
          className="relative h-[5px] w-full rounded-full"
          style={{
            background:
              'linear-gradient(90deg, rgba(255,159,10,0.85) 0%, rgba(255,214,10,0.85) 28%, rgba(100,210,255,0.85) 65%, rgba(95,211,95,0.9) 100%)',
          }}
        >
          <span
            className="absolute top-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.48)]"
            style={{ left: `${pct}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[10px] text-white/52 tabular-nums">
          <span>0</span>
          <span>10</span>
          <span>20</span>
          <span>30+ {t.weatherVisibilityUnit}</span>
        </div>
      </div>

      <div className="space-y-1 border-t border-white/[0.10] pt-2.5">
        <div className="text-[12px] font-semibold text-white/90">{t.weatherDailySummary}</div>
        <p className="text-[12px] leading-relaxed text-white/76">{note}</p>
      </div>
    </div>
  );
};

const AveragesDetailPanel: React.FC<{
  snapshot: WeatherSnapshot;
  lang: SupportedLang;
}> = ({ snapshot, lang }) => {
  const t = useT();
  const [tab, setTab] = useState<'temp' | 'precip'>('temp');
  const avg = snapshot.climateAverages;
  if (!avg) {
    return (
      <div className="py-8 text-center text-[12px] text-white/60">
        {t.weatherConditionsNoData}
      </div>
    );
  }

  const todayHigh = Number(snapshot.tempMax);
  const diff = Number.isFinite(todayHigh) ? Math.round(todayHigh - avg.todayAvgHigh) : 0;
  const diffText = diff > 0 ? `+${diff}°` : `${diff}°`;
  const curMonth = new Date().getMonth() + 1;
  const curMonthStats = avg.monthly.find((m) => m.month === curMonth);

  const monthMin = Math.min(...avg.monthly.map((m) => m.avgLow));
  const monthMax = Math.max(...avg.monthly.map((m) => m.avgHigh));
  const tempSpan = Math.max(1, monthMax - monthMin);
  const maxMonthPrecip = Math.max(1, ...avg.monthly.map((m) => m.avgPrecip));

  return (
    <div className="flex min-h-[296px] flex-col gap-3.5">
      {/* 分段切换：气温 | 降水 */}
      <div className="flex shrink-0 rounded-full bg-white/[0.08] p-0.5 ring-1 ring-inset ring-white/[0.10]">
        {(['temp', 'precip'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setTab(mode)}
            className={`flex-1 rounded-full py-1 text-[12px] font-medium transition cursor-pointer ${
              tab === mode
                ? 'bg-white/[0.20] text-white'
                : 'text-white/62 hover:text-white/88'
            }`}
          >
            {mode === 'temp' ? t.weatherAvgTabTemp : t.weatherAvgTabPrecip}
          </button>
        ))}
      </div>

      {tab === 'temp' ? (
        <div className="flex flex-1 flex-col gap-3.5">
          <div className="flex h-[48px] flex-col justify-center">
            <div className="text-[24px] font-medium leading-tight tracking-[-0.02em] text-white tabular-nums">
              {t.weatherAvgVsPrefix}
              {diffText}
            </div>
            <div className="mt-0.5 text-[11.5px] text-white/64 tabular-nums">
              {t.weatherAvgHighPrefix}
              {avg.todayAvgHigh}°
            </div>
          </div>

          <div className="rounded-[14px] bg-white/[0.06] px-3 py-2.5 ring-1 ring-inset ring-white/[0.08]">
            <div className="mb-1.5 flex h-[16px] items-center justify-between text-[11px] text-white/66">
              <span>{t.weatherAvgMonthlyTitle}</span>
              <span className="tabular-nums">
                {monthMin}° – {monthMax}°
              </span>
            </div>
            <div className="flex h-[108px] items-end gap-1.5">
              {avg.monthly.map((m) => {
                const bottomPct = Math.max(0, Math.min(92, ((m.avgLow - monthMin) / tempSpan) * 100));
                const heightPct = Math.max(10, Math.min(100 - bottomPct, ((m.avgHigh - m.avgLow) / tempSpan) * 100));
                const isCurrent = m.month === curMonth;
                return (
                  <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                    <div className="relative h-[86px] w-full">
                      <span
                        title={`${m.month}${t.weatherAvgMonthUnit}: ${m.avgLow}°–${m.avgHigh}°`}
                        style={{
                          bottom: `${bottomPct}%`,
                          height: `${heightPct}%`,
                        }}
                        className={`absolute inset-x-0 mx-auto w-[7px] rounded-full ${
                          isCurrent
                            ? 'bg-gradient-to-t from-[#64d2ff] to-[#ffd60a] ring-1 ring-white/80'
                            : 'bg-gradient-to-t from-[#5ac8fa]/55 to-[#6ee7b7]/70'
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[9.5px] tabular-nums ${
                        isCurrent ? 'font-semibold text-white' : 'text-white/52'
                      }`}
                    >
                      {m.month}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="min-h-[60px] space-y-1 border-t border-white/[0.10] pt-2.5">
            <div className="text-[12px] font-semibold text-white/90">{t.weatherDailySummary}</div>
            <p className="text-[12px] leading-relaxed text-white/76 tabular-nums">
              {t.weatherAvgSummaryPrefix}
              {avg.todayRangeMin}°{t.weatherAvgSummaryMid}
              {avg.todayRangeMax}°{t.weatherAvgSummaryEnd}
              {avg.todayAvgHigh}°{t.weatherAvgTodayHighMid}
              {snapshot.tempMax}°{lang === 'zh-CN' ? '。' : '.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-3.5">
          <div className="flex h-[48px] flex-col justify-center">
            <div className="text-[24px] font-medium leading-tight tracking-[-0.02em] text-white tabular-nums">
              {curMonthStats?.avgPrecip ?? 0}{' '}
              <span className="text-[15px] font-medium text-white/82">{t.weatherPrecipUnit}</span>
            </div>
            <div className="mt-0.5 text-[11.5px] text-white/64">
              {curMonth}
              {t.weatherAvgMonthUnit} · {t.weatherAvgMonthlyTitle}
            </div>
          </div>

          <div className="rounded-[14px] bg-white/[0.06] px-3 py-2.5 ring-1 ring-inset ring-white/[0.08]">
            <div className="mb-1.5 flex h-[16px] items-center justify-between text-[11px] text-white/66">
              <span>{t.weatherAvgMonthlyTitle}</span>
              <span className="tabular-nums">
                0 – {maxMonthPrecip} {t.weatherPrecipUnit}
              </span>
            </div>
            <div className="flex h-[108px] items-end gap-1.5">
              {avg.monthly.map((m) => {
                const hPct = Math.max(4, Math.round((m.avgPrecip / maxMonthPrecip) * 100));
                const isCurrent = m.month === curMonth;
                return (
                  <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex h-[86px] w-full items-end justify-center">
                      <span
                        title={`${m.month}${t.weatherAvgMonthUnit}: ${m.avgPrecip} ${t.weatherPrecipUnit}`}
                        style={{ height: `${hPct}%` }}
                        className={`w-[8px] rounded-t-[3px] ${
                          isCurrent ? 'bg-[#55bef0]' : 'bg-[#55bef0]/45'
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[9.5px] tabular-nums ${
                        isCurrent ? 'font-semibold text-white' : 'text-white/52'
                      }`}
                    >
                      {m.month}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="min-h-[60px] space-y-1 border-t border-white/[0.10] pt-2.5">
            <div className="text-[12px] font-semibold text-white/90">{t.weatherDailySummary}</div>
            <p className="text-[12px] leading-relaxed text-white/76 tabular-nums">
              {t.weatherAvgPrecipSummaryPrefix}
              {curMonthStats?.avgPrecip ?? 0} {t.weatherPrecipUnit}
              {lang === 'zh-CN' ? '。' : '.'}
            </p>
          </div>
        </div>
      )}

      <div className="mt-auto shrink-0 text-[10.5px] text-white/48">
        {t.weatherAvgSourcePrefix}
        {avg.yearsSpan})
      </div>
    </div>
  );
};

const AlertListPanel: React.FC<{ snapshot: WeatherSnapshot }> = ({ snapshot }) => {
  const t = useT();
  const alerts = snapshot.alerts ?? [];

  return (
    <div className="space-y-2.5">
      {alerts.map((alert) => (
        <div
          key={alert.id}
          className="rounded-[14px] bg-white/[0.06] p-3 ring-1 ring-inset ring-white/[0.08]"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {alert.typeName && (
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${formatAlertBadgeColor(alert.severityColor)}`}
              >
                {alert.typeName}
                {alert.level ? ` · ${alert.level}` : ''}
              </span>
            )}
            {alert.pubTime && (
              <span className="text-[10.5px] text-white/50 tabular-nums">
                {formatAlertTime(alert.pubTime)}
              </span>
            )}
          </div>
          <div className="mt-1.5 text-[13px] font-semibold leading-snug text-white">
            {alert.title}
          </div>
          {alert.sender && (
            <div className="mt-0.5 text-[11px] text-white/56">{alert.sender}</div>
          )}
          <p className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed text-white/78">
            {alert.text}
          </p>
        </div>
      ))}

      <a
        href={
          [snapshot.alertFxLink, snapshot.fxLink].find(
            (u) => typeof u === 'string' && /^https?:\/\//i.test(u)
          ) || 'https://www.qweather.com/'
        }
        target="_blank"
        rel="noopener noreferrer"
        className="flex w-full items-center justify-center gap-1.5 rounded-[12px] bg-white/[0.10] py-2 text-[12px] font-medium text-white/90 ring-1 ring-inset ring-white/[0.14] transition hover:bg-white/[0.18]"
      >
        <span>{t.weatherAlertViewSource}</span>
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
    </div>
  );
};

export const WeatherMetricPopover: React.FC<WeatherMetricPopoverProps> = ({
  kind,
  anchorRect,
  snapshot,
  lang,
  loading = false,
  onClose,
}) => {
  const t = useT();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState(320);

  useLayoutEffect(() => {
    if (!kind || !panelRef.current) return;
    let rafId: number | null = null;
    const update = () => {
      if (!panelRef.current) return;
      const h = panelRef.current.getBoundingClientRect().height;
      if (h > 0) {
        setMeasuredHeight((prev) => (Math.abs(prev - h) < 0.5 ? prev : h));
      }
    };
    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        update();
      });
    };
    update();
    const ro = new ResizeObserver(scheduleUpdate);
    ro.observe(panelRef.current);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [kind, snapshot, loading]);

  useEffect(() => {
    if (!kind) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('mousedown', onDown);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onDown);
    };
  }, [kind, onClose]);

  const g3BorderRef = useSquircle<HTMLDivElement>(null, {
    radius: 18,
    enabled: Boolean(kind && anchorRect),
    border: { width: 1, color: 'rgba(255, 255, 255, 0.14)' },
  });
  const g3ContentClipRef = useSquircle<HTMLDivElement>(null, {
    radius: 18,
    enabled: Boolean(kind && anchorRect),
  });

  if (!kind || !anchorRect || typeof document === 'undefined') return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const spaceRight = vw - anchorRect.right;
  const spaceLeft = anchorRect.left;

  let left = anchorRect.right + 12;
  let arrowSide: 'left' | 'right' | 'none' = 'left';

  if (spaceRight < POPOVER_WIDTH + VIEWPORT_MARGIN + 12) {
    if (spaceLeft >= POPOVER_WIDTH + VIEWPORT_MARGIN + 12) {
      left = anchorRect.left - POPOVER_WIDTH - 12;
      arrowSide = 'right';
    } else {
      left = Math.max(VIEWPORT_MARGIN, (vw - POPOVER_WIDTH) / 2);
      arrowSide = 'none';
    }
  }

  const clampedHeight = Math.min(measuredHeight, vh - VIEWPORT_MARGIN * 2);
  const maxTop = Math.max(VIEWPORT_MARGIN, vh - clampedHeight - VIEWPORT_MARGIN);
  const preferredTop = anchorRect.top + anchorRect.height / 2 - clampedHeight / 2;
  const top = Math.max(VIEWPORT_MARGIN, Math.min(maxTop, preferredTop));
  const arrowTop = Math.max(
    26,
    Math.min(clampedHeight - 26, anchorRect.top + anchorRect.height / 2 - top)
  );

  const hasDetailedHourly = Boolean(
    snapshot.hourly &&
      snapshot.hourly.length >= 2 &&
      (snapshot.hourly[0].windSpeed !== undefined ||
        snapshot.hourly[0].humidity !== undefined ||
        snapshot.hourly[0].pressure !== undefined)
  );
  const needsDetailedSync =
    (kind === 'wind' || kind === 'humidity' || kind === 'pressure' || kind === 'precip') &&
    !hasDetailedHourly;

  const isNextSunrise =
    getSunCycleState(snapshot.sunrise, snapshot.sunset, snapshot.daily?.[1]?.sunrise)?.nextEvent ===
    'sunrise';

  const headerMeta: Record<
    WeatherMetricPopoverKind,
    { title: string; icon: React.ReactNode }
  > = {
    conditions: {
      title: t.weatherConditionsTitle,
      icon: <Cloud className="h-3.5 w-3.5 text-white/80" />,
    },
    feels: {
      title: t.weatherCardFeels,
      icon: <Thermometer className="h-3.5 w-3.5 text-white/80" />,
    },
    wind: {
      title: t.weatherCardWind,
      icon: <Wind className="h-3.5 w-3.5 text-white/80" />,
    },
    humidity: {
      title: t.weatherHumidity,
      icon: <Droplets className="h-3.5 w-3.5 text-white/80" />,
    },
    pressure: {
      title: t.weatherPressure,
      icon: <Gauge className="h-3.5 w-3.5 text-white/80" />,
    },
    aqi: {
      title: t.weatherAqiTitle,
      icon: <Sun className="h-3.5 w-3.5 text-white/80" />,
    },
    precip: {
      title: t.weatherPrecipTitleShort,
      icon: <CloudRain className="h-3.5 w-3.5 text-white/80" />,
    },
    sun: {
      title: isNextSunrise ? t.weatherSunrise : t.weatherSunset,
      icon: isNextSunrise ? (
        <Sunrise className="h-3.5 w-3.5 text-white/80" />
      ) : (
        <Sunset className="h-3.5 w-3.5 text-white/80" />
      ),
    },
    uv: {
      title: t.weatherCardUv,
      icon: <Sun className="h-3.5 w-3.5 text-white/80" />,
    },
    visibility: {
      title: t.weatherVisibility,
      icon: <Eye className="h-3.5 w-3.5 text-white/80" />,
    },
    averages: {
      title: t.weatherAvgTitle,
      icon: <TrendingUp className="h-3.5 w-3.5 text-white/80" />,
    },
    alert: {
      title: t.weatherExtremeAlert,
      icon: <AlertTriangle className="h-3.5 w-3.5 text-[#ffd60a]" />,
    },
  };

  return createPortal(
    <div
      ref={panelRef}
      style={{ top, left, width: POPOVER_WIDTH, fontFamily: MAC_SYSTEM_FONT }}
      data-theme="dark"
      className="fixed z-[10050] max-h-[calc(100vh-32px)] text-white"
    >
      {/* 独立毛玻璃底壳层（避免自身或父级透明过渡截断 Backdrop Root） */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[18px] bg-[#18202c]/86 backdrop-blur-2xl shadow-[0_22px_58px_rgba(0,0,0,0.48)]"
      />
      <div
        ref={g3BorderRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20"
      />
      {arrowSide === 'left' && (
        <span
          aria-hidden="true"
          style={{ top: arrowTop }}
          className="pointer-events-none absolute -left-[5px] h-2.5 w-2.5 -translate-y-1/2 rotate-45 border-b border-l border-white/[0.14] bg-[#18202c]/90"
        />
      )}
      {arrowSide === 'right' && (
        <span
          aria-hidden="true"
          style={{ top: arrowTop }}
          className="pointer-events-none absolute -right-[5px] h-2.5 w-2.5 -translate-y-1/2 rotate-45 border-r border-t border-white/[0.14] bg-[#18202c]/90"
        />
      )}

      <div
        ref={g3ContentClipRef}
        className="relative z-10 flex max-h-[calc(100vh-32px)] flex-col overflow-hidden rounded-[18px]"
      >
        <div className="flex shrink-0 items-center justify-between px-4 pb-1 pt-3">
          <span className="w-6" aria-hidden="true" />
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-white/90">
            {headerMeta[kind].icon}
            <span>{headerMeta[kind].title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.08] text-white/70 transition hover:bg-white/[0.18] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2">
          {needsDetailedSync && loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-white/70">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t.weatherConditionsRefreshing}</span>
            </div>
          ) : (
            <>
              {kind === 'conditions' && <ConditionsChartPanel snapshot={snapshot} lang={lang} />}
              {kind === 'feels' && (
                <ConditionsChartPanel snapshot={snapshot} lang={lang} highlightFeels />
              )}
              {kind === 'wind' && <WindChartPanel snapshot={snapshot} lang={lang} />}
              {kind === 'humidity' && <HumidityChartPanel snapshot={snapshot} lang={lang} />}
              {kind === 'pressure' && <PressureChartPanel snapshot={snapshot} lang={lang} />}
              {kind === 'aqi' && <AqiDetailPanel snapshot={snapshot} lang={lang} />}
              {kind === 'precip' && <PrecipDetailPanel snapshot={snapshot} lang={lang} />}
              {kind === 'sun' && <SunDetailPanel snapshot={snapshot} />}
              {kind === 'uv' && <UvDetailPanel snapshot={snapshot} lang={lang} />}
              {kind === 'visibility' && <VisibilityDetailPanel snapshot={snapshot} />}
              {kind === 'averages' && <AveragesDetailPanel snapshot={snapshot} lang={lang} />}
              {kind === 'alert' && <AlertListPanel snapshot={snapshot} />}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
