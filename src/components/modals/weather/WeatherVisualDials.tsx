import { getIntlLocale, isZhLang, type SupportedLang } from '../../../i18n/types';
import { useAppStore } from '../../../store/useAppStore';
import React, { useId, useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, Equal } from 'lucide-react';

export const HeroHighLowStack: React.FC<{
  high: string;
  low: string;
  lang: SupportedLang;
  highLabel: string;
  lowLabel: string;
}> = ({ high, low, lang, highLabel, lowLabel }) => {
  if (!isZhLang(lang)) {
    return (
      <div className="mt-1 flex items-center gap-2.5 text-[15px] font-medium text-white/92 tabular-nums">
        <span>{`${highLabel}${high}°`}</span>
        <span>{`${lowLabel}${low}°`}</span>
      </div>
    );
  }

  return (
    <div className="mt-1 flex items-center gap-3.5 text-white tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.18)]">
      {[
        { label: highLabel, value: high },
        { label: lowLabel, value: low },
      ].map((item) => (
        <div key={item.label} className="flex items-center gap-1">
          <div className="flex flex-col items-center justify-center text-[10.5px] font-semibold leading-[1.08] text-white/88">
            {Array.from(item.label).map((ch, idx) => (
              <span key={`${ch}-${idx}`}>{ch}</span>
            ))}
          </div>
          <span className="text-[24px] font-medium leading-none tracking-[-0.02em]">
            {item.value}°
          </span>
        </div>
      ))}
    </div>
  );
};

export const BentoSunEventIcon: React.FC<{ event: 'sunrise' | 'sunset'; className?: string }> = ({
  event,
  className = 'h-5 w-5',
}) => (
  <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
    <path
      d="M5 19.5h18"
      stroke="rgba(255,255,255,0.85)"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M8.5 19.5a5.5 5.5 0 0 1 11 0"
      fill="#FFD60A"
      stroke="#FFD60A"
      strokeWidth="1.2"
    />
    {event === 'sunrise' ? (
      <path
        d="M14 11V5.5m0 0-2.6 2.6M14 5.5l2.6 2.6"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : (
      <path
        d="M14 5.5V11m0 0-2.6-2.6M14 11l2.6-2.6"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
  </svg>
);

export const WindCompassDial: React.FC<{
  scale?: string;
  speed?: string;
  dirLabel?: string;
  deg: number | null;
  labels: { n: string; e: string; s: string; w: string; speedUnit: string; scaleUnit: string };
}> = ({ scale, speed, dirLabel, deg, labels }) => {
  const ticks = useMemo(() => Array.from({ length: 72 }, (_, i) => i * 5), []);
  const hasScale = Boolean(scale && scale.trim());
  const numSpeed = speed !== undefined && speed !== '' ? Number(speed) : NaN;
  const centerValue = hasScale ? scale! : Number.isFinite(numSpeed) ? String(Math.round(numSpeed)) : '--';
  const centerUnit = hasScale ? labels.scaleUnit : Number.isFinite(numSpeed) ? labels.speedUnit : '';

  return (
    <div className="relative flex h-[106px] w-[106px] shrink-0 items-center justify-center select-none">
      <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="rgba(255,255,255,0.035)"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="0.6"
        />
        {ticks.map((angle) => {
          const isCardinal = angle % 90 === 0;
          const isMajor = angle % 30 === 0;
          const rad = (angle * Math.PI) / 180;
          const rOuter = 44.5;
          const rInner = isCardinal ? 39 : isMajor ? 40.8 : 42.2;
          const x1 = 50 + Math.sin(rad) * rInner;
          const y1 = 50 - Math.cos(rad) * rInner;
          const x2 = 50 + Math.sin(rad) * rOuter;
          const y2 = 50 - Math.cos(rad) * rOuter;
          return (
            <line
              key={angle}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={
                angle === 0
                  ? 'rgba(255,255,255,0.92)'
                  : isCardinal
                  ? 'rgba(255,255,255,0.62)'
                  : 'rgba(255,255,255,0.22)'
              }
              strokeWidth={isCardinal ? 1.3 : 0.75}
              strokeLinecap="round"
            />
          );
        })}

        {/* 指针仅在最外圈刻度带与中心内环之间绘制，避开 r=31 方位汉字圈 */}
        {deg !== null && (
          <g transform={`rotate(${deg} 50 50)`}>
            <line
              x1="50"
              y1="6"
              x2="50"
              y2="16"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="50" cy="4.5" r="2.7" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
            <line
              x1="50"
              y1="84"
              x2="50"
              y2="92"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path d="M50 96.5 L46.6 90.2 L53.4 90.2 Z" fill="#FFFFFF" />
          </g>
        )}

        <text
          x="50"
          y="25.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.94)"
          fontSize="8.5"
          fontWeight="600"
        >
          {labels.n}
        </text>
        <text
          x="74.5"
          y="50"
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.78)"
          fontSize="8.5"
          fontWeight="600"
        >
          {labels.e}
        </text>
        <text
          x="50"
          y="74.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.78)"
          fontSize="8.5"
          fontWeight="600"
        >
          {labels.s}
        </text>
        <text
          x="25.5"
          y="50"
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.78)"
          fontSize="8.5"
          fontWeight="600"
        >
          {labels.w}
        </text>
      </svg>

      <div
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
        title={dirLabel}
      >
        <span className="text-[20px] font-semibold leading-none tracking-tight text-white tabular-nums">
          {centerValue}
        </span>
        {centerUnit && (
          <span className="mt-0.5 text-[10px] font-medium leading-none text-white/80">
            {centerUnit}
          </span>
        )}
      </div>
    </div>
  );
};

export const SunArcMiniGraphic: React.FC<{
  curveU: number | null;
  isDaytime: boolean;
}> = ({ curveU, isDaytime }) => {
  const uid = useId().replace(/:/g, '');
  const dayClipId = `modal-sun-day-${uid}`;
  const nightClipId = `modal-sun-night-${uid}`;

  const pathD = useMemo(() => {
    const w = 160;
    const horizonY = 28;
    const amp = 19;
    const steps = 48;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const x = (u * w).toFixed(2);
      const y = (horizonY - amp * Math.sin((u - 0.25) * 2 * Math.PI)).toFixed(2);
      pts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
    }
    return pts.join(' ');
  }, []);

  const dotPos = useMemo(() => {
    if (curveU === null) return null;
    const xPct = curveU * 100;
    const y = 28 - 19 * Math.sin((curveU - 0.25) * 2 * Math.PI);
    const yPct = (y / 52) * 100;
    return { xPct, yPct };
  }, [curveU]);

  return (
    <div className="relative h-[44px] w-full select-none">
      <svg
        viewBox="0 0 160 52"
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={dayClipId}>
            <rect x="0" y="0" width="160" height="28" />
          </clipPath>
          <clipPath id={nightClipId}>
            <rect x="0" y="28" width="160" height="24" />
          </clipPath>
        </defs>
        <line
          x1="0"
          y1="28"
          x2="160"
          y2="28"
          stroke="rgba(255,255,255,0.38)"
          strokeWidth="1"
        />
        <path
          d={pathD}
          fill="none"
          stroke="rgba(255,255,255,0.20)"
          strokeWidth="2.1"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          clipPath={`url(#${nightClipId})`}
        />
        <path
          d={pathD}
          fill="none"
          stroke="rgba(255,255,255,0.82)"
          strokeWidth="2.2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          clipPath={`url(#${dayClipId})`}
        />
      </svg>
      {dotPos && (
        <span
          className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
            isDaytime
              ? 'bg-white shadow-[0_0_8px_2px_rgba(255,255,255,0.92),0_0_14px_3px_rgba(255,235,160,0.45)]'
              : 'bg-white/75 shadow-[0_0_6px_1px_rgba(255,255,255,0.4)]'
          }`}
          style={{ left: `${dotPos.xPct}%`, top: `${dotPos.yPct}%` }}
        />
      )}
    </div>
  );
};

export const PressureDial: React.FC<{
  pressure: string;
  unitLabel: string;
  lowLabel: string;
  highLabel: string;
  trend?: 'rising' | 'falling' | 'steady' | null;
}> = ({ pressure, unitLabel, lowLabel, highLabel, trend }) => {
  const lang = useAppStore((s) => s.settings.lang);
  const val = Number(pressure);
  const clamped = Number.isFinite(val) ? Math.max(970, Math.min(1050, val)) : 1013;
  const ratio = (clamped - 970) / 80;
  const startDeg = -132;
  const sweepDeg = 264;
  const pointerDeg = startDeg + ratio * sweepDeg;

  const ticks = useMemo(() => Array.from({ length: 33 }, (_, i) => startDeg + (i / 32) * sweepDeg), []);
  const formattedVal = Number.isFinite(val)
    ? Math.round(val).toLocaleString(getIntlLocale(lang))
    : pressure;

  return (
    <div className="relative mx-auto flex h-[92px] w-[112px] flex-col items-center justify-center select-none">
      <svg viewBox="0 0 112 90" className="h-full w-full overflow-visible" aria-hidden="true">
        {ticks.map((deg, idx) => {
          const rad = (deg * Math.PI) / 180;
          const cx = 56;
          const cy = 50;
          const rOut = 41;
          const rIn = idx === 16 ? 32 : idx % 4 === 0 ? 34 : 36;
          const x1 = cx + Math.sin(rad) * rIn;
          const y1 = cy - Math.cos(rad) * rIn;
          const x2 = cx + Math.sin(rad) * rOut;
          const y2 = cy - Math.cos(rad) * rOut;
          return (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={idx === 16 ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.28)'}
              strokeWidth={idx === 16 ? 1.5 : 1.05}
              strokeLinecap="round"
            />
          );
        })}

        <g transform={`rotate(${pointerDeg} 56 50)`}>
          <line
            x1="56"
            y1="8"
            x2="56"
            y2="19.5"
            stroke="#FFFFFF"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>
      </svg>

      <div className="pointer-events-none absolute inset-x-0 top-[25px] flex flex-col items-center">
        {trend === 'rising' ? (
          <ArrowUpRight className="mb-0.5 h-3 w-3 text-white/82" />
        ) : trend === 'falling' ? (
          <ArrowDownRight className="mb-0.5 h-3 w-3 text-white/82" />
        ) : (
          <Equal className="mb-0.5 h-3 w-3 text-white/78" />
        )}
        <span className="text-[17px] font-semibold leading-none tracking-tight text-white tabular-nums">
          {formattedVal}
        </span>
        <span className="mt-1 text-[10px] font-medium leading-none text-white/76">{unitLabel}</span>
      </div>
      <div className="pointer-events-none absolute inset-x-4 bottom-0.5 flex items-center justify-between text-[10px] font-medium text-white/65">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
};
