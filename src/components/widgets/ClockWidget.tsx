import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ClockData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { FlipClockDisplay } from './FlipClockDisplay';
import {
  getMacWidgetSurfaceStyle,
  MAC_ROUNDED_FONT,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface ClockWidgetProps {
  data: ClockData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onOpenModal?: () => void;
}

function getClockHandAngles(date: Date) {
  const sec = date.getSeconds() + date.getMilliseconds() / 1000;
  const min = date.getMinutes() + sec / 60;
  const hr = (date.getHours() % 12) + min / 60;
  return {
    hrDeg: hr * 30,
    minDeg: min * 6,
    secDeg: sec * 6,
  };
}

function useSmoothClockHands(center: number) {
  const hourRef = useRef<SVGGElement>(null);
  const minRef = useRef<SVGGElement>(null);
  const secRef = useRef<SVGGElement>(null);

  useEffect(() => {
    let rafId = 0;

    const applyHands = () => {
      const { hrDeg, minDeg, secDeg } = getClockHandAngles(new Date());
      hourRef.current?.setAttribute('transform', `rotate(${hrDeg} ${center} ${center})`);
      minRef.current?.setAttribute('transform', `rotate(${minDeg} ${center} ${center})`);
      secRef.current?.setAttribute('transform', `rotate(${secDeg} ${center} ${center})`);
    };

    const tick = () => {
      if (!document.hidden) {
        applyHands();
      }
      rafId = requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      if (!document.hidden) applyHands();
    };

    applyHands();
    rafId = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [center]);

  return {
    hourRef,
    minRef,
    secRef,
    initialAngles: getClockHandAngles(new Date()),
  };
}

const AppleClockStaticDial: React.FC<{ dark?: boolean }> = React.memo(({ dark = true }) => (
  <>
    {Array.from({ length: 12 }, (_, idx) => {
      const hour = idx === 0 ? 12 : idx;
      const angle = (idx * 30 - 90) * (Math.PI / 180);

      if (idx % 3 === 0) {
        const tx = 100 + Math.cos(angle) * 74;
        const ty = 100 + Math.sin(angle) * 74;
        return (
          <text
            key={hour}
            x={tx}
            y={ty}
            fill={dark ? '#98989d' : '#6c6c70'}
            fontSize="21"
            fontWeight="600"
            fontFamily={MAC_ROUNDED_FONT}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {hour}
          </text>
        );
      }

      const x1 = 100 + Math.cos(angle) * 73;
      const y1 = 100 + Math.sin(angle) * 73;
      const x2 = 100 + Math.cos(angle) * 80;
      const y2 = 100 + Math.sin(angle) * 80;
      return (
        <line
          key={hour}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={dark ? '#636366' : '#aeaeb2'}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      );
    })}
  </>
));

export const AppleClockAnalogFace: React.FC<{ dark?: boolean; compact?: boolean }> = ({
  dark = true,
  compact = false,
}) => {
  const { hourRef, minRef, secRef, initialAngles } = useSmoothClockHands(100);
  const handColor = dark ? '#f2f2f7' : '#1c1c1e';
  const secondColor = dark ? '#ff453a' : '#ff3b30';

  return (
    <div
      className={`relative flex items-center justify-center rounded-full ${
        compact ? 'h-[90%] aspect-square' : 'h-[82%] aspect-square'
      }`}
      style={{
        background: dark
          ? 'radial-gradient(circle at 50% 40%, #2c2c2e 0%, #1c1c1e 85%)'
          : 'radial-gradient(circle at 50% 40%, #ffffff 0%, #f2f2f7 88%)',
        boxShadow: dark
          ? '0 4px 12px rgba(0, 0, 0, 0.42), inset 0 0 0 1px rgba(255, 255, 255, 0.08)'
          : '0 4px 12px rgba(15, 23, 42, 0.08), inset 0 0 0 1px rgba(0, 0, 0, 0.06)',
      }}
    >
      <svg viewBox="0 0 200 200" className="h-full w-full">
        <AppleClockStaticDial dark={dark} />

        <g ref={hourRef} transform={`rotate(${initialAngles.hrDeg} 100 100)`}>
          <line
            x1="100"
            y1="100"
            x2="100"
            y2="54"
            stroke={handColor}
            strokeWidth="7.5"
            strokeLinecap="round"
          />
        </g>

        <g ref={minRef} transform={`rotate(${initialAngles.minDeg} 100 100)`}>
          <line
            x1="100"
            y1="100"
            x2="100"
            y2="25"
            stroke={handColor}
            strokeWidth="7"
            strokeLinecap="round"
          />
        </g>

        <g ref={secRef} transform={`rotate(${initialAngles.secDeg} 100 100)`}>
          <line
            x1="100"
            y1="112"
            x2="100"
            y2="19"
            stroke={secondColor}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>

        <circle cx="100" cy="100" r="5" fill={secondColor} />
        <circle cx="100" cy="100" r="2.2" fill={dark ? '#1c1c1e' : '#ffffff'} />
      </svg>
    </div>
  );
};

const MacMinimalNumericDial: React.FC<{ dark?: boolean }> = React.memo(({ dark = false }) => (
  <>
    {Array.from({ length: 60 }, (_, idx) => {
      if (idx % 5 === 0) return null;
      const angle = (idx * 6 - 90) * (Math.PI / 180);
      const x1 = 100 + Math.cos(angle) * 86;
      const y1 = 100 + Math.sin(angle) * 86;
      const x2 = 100 + Math.cos(angle) * 90;
      const y2 = 100 + Math.sin(angle) * 90;
      return (
        <line
          key={`tick-${idx}`}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={dark ? 'rgba(255,255,255,0.2)' : 'rgba(28,28,30,0.16)'}
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      );
    })}
    {Array.from({ length: 12 }, (_, idx) => {
      const num = idx === 0 ? 12 : idx;
      const angle = (idx * 30 - 90) * (Math.PI / 180);
      const tx = 100 + Math.cos(angle) * 72;
      const ty = 100 + Math.sin(angle) * 72;
      return (
        <text
          key={num}
          x={tx}
          y={ty}
          fill={dark ? '#f2f2f7' : '#1c1c1e'}
          fontSize="16"
          fontWeight="600"
          fontFamily={MAC_ROUNDED_FONT}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {num}
        </text>
      );
    })}
  </>
));

export const MacMinimalAnalogFace: React.FC<{ dark?: boolean; compact?: boolean }> = ({
  dark = false,
  compact = false,
}) => {
  const { hourRef, minRef, secRef, initialAngles } = useSmoothClockHands(100);
  const handColor = dark ? '#ffffff' : '#1c1c1e';
  const secondColor = '#ff9500';

  return (
    <div
      className={`relative flex items-center justify-center rounded-full ${
        compact ? 'h-[90%] aspect-square' : 'h-[82%] aspect-square'
      }`}
      style={{
        backgroundColor: dark ? '#1c1c1e' : '#ffffff',
        boxShadow: dark
          ? '0 4px 12px rgba(0, 0, 0, 0.36), inset 0 0 0 1px rgba(255, 255, 255, 0.1)'
          : '0 4px 12px rgba(15, 23, 42, 0.08), inset 0 0 0 1px rgba(0, 0, 0, 0.06)',
      }}
    >
      <svg viewBox="0 0 200 200" className="h-full w-full">
        <MacMinimalNumericDial dark={dark} />
        <g ref={hourRef} transform={`rotate(${initialAngles.hrDeg} 100 100)`}>
          <line x1="100" y1="100" x2="100" y2="56" stroke={handColor} strokeWidth="6.5" strokeLinecap="round" />
        </g>
        <g ref={minRef} transform={`rotate(${initialAngles.minDeg} 100 100)`}>
          <line x1="100" y1="100" x2="100" y2="28" stroke={handColor} strokeWidth="5.2" strokeLinecap="round" />
        </g>
        <g ref={secRef} transform={`rotate(${initialAngles.secDeg} 100 100)`}>
          <line x1="100" y1="114" x2="100" y2="22" stroke={secondColor} strokeWidth="2.2" strokeLinecap="round" />
        </g>
        <circle cx="100" cy="100" r="4.5" fill={secondColor} />
        <circle cx="100" cy="100" r="2" fill={dark ? '#1c1c1e' : '#ffffff'} />
      </svg>
    </div>
  );
};

const AppleWatchStaticDial: React.FC<{ dark?: boolean }> = React.memo(({ dark = true }) => (
  <>
    {Array.from({ length: 60 }, (_, i) => {
      const angle = (i * 6 - 90) * (Math.PI / 180);
      if (i % 5 === 0) {
        const label = String(i === 0 ? 60 : i).padStart(2, '0');
        const tx = 162.5 + Math.cos(angle) * 140;
        const ty = 162.5 + Math.sin(angle) * 140;
        return (
          <text
            key={i}
            x={tx}
            y={ty}
            fill={dark ? '#8e8e93' : '#6c6c70'}
            fontSize="13"
            fontWeight="500"
            fontFamily={MAC_SYSTEM_FONT}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {label}
          </text>
        );
      }
      const x1 = 162.5 + Math.cos(angle) * 136;
      const y1 = 162.5 + Math.sin(angle) * 136;
      const x2 = 162.5 + Math.cos(angle) * 144;
      const y2 = 162.5 + Math.sin(angle) * 144;
      return (
        <line
          key={i}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={dark ? '#636366' : '#c7c7cc'}
          strokeWidth="2"
          strokeLinecap="round"
        />
      );
    })}

    {Array.from({ length: 12 }, (_, idx) => {
      const num = idx + 1;
      const angle = (num * 30 - 90) * (Math.PI / 180);
      const x = 162.5 + Math.cos(angle) * 105;
      const y = 162.5 + Math.sin(angle) * 105;
      return (
        <text
          key={num}
          x={x}
          y={y}
          fill={dark ? '#ffffff' : '#1c1c1e'}
          fontSize="34"
          fontWeight="600"
          fontFamily={MAC_ROUNDED_FONT}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {num}
        </text>
      );
    })}
  </>
));

export const AppleWatchAnalogFace: React.FC<{ dark?: boolean; compact?: boolean }> = ({
  dark = true,
  compact = false,
}) => {
  const { hourRef, minRef, secRef, initialAngles } = useSmoothClockHands(162.5);
  const handColor = dark ? '#ffffff' : '#1c1c1e';
  const secondColor = dark ? '#ff9f0a' : '#ff9500';
  const innerDotColor = dark ? '#1c1c1e' : '#ffffff';

  return (
    <div
      className={`relative flex items-center justify-center rounded-full ${
        compact ? 'h-[94%] aspect-square' : 'h-[86%] aspect-square'
      }`}
    >
      <svg viewBox="0 0 325 325" className="h-full w-full">
        <AppleWatchStaticDial dark={dark} />

        <g ref={hourRef} transform={`rotate(${initialAngles.hrDeg} 162.5 162.5)`}>
          <line x1="162.5" y1="162.5" x2="162.5" y2="128" stroke={handColor} strokeWidth="4" strokeLinecap="round" />
          <line x1="162.5" y1="132" x2="162.5" y2="88" stroke={handColor} strokeWidth="10" strokeLinecap="round" />
        </g>

        <g ref={minRef} transform={`rotate(${initialAngles.minDeg} 162.5 162.5)`}>
          <line x1="162.5" y1="162.5" x2="162.5" y2="128" stroke={handColor} strokeWidth="4" strokeLinecap="round" />
          <line x1="162.5" y1="132" x2="162.5" y2="46" stroke={handColor} strokeWidth="9" strokeLinecap="round" />
        </g>

        <g ref={secRef} transform={`rotate(${initialAngles.secDeg} 162.5 162.5)`}>
          <line x1="162.5" y1="186" x2="162.5" y2="30" stroke={secondColor} strokeWidth="3" strokeLinecap="round" />
        </g>

        <circle cx="162.5" cy="162.5" r="8" fill={handColor} />
        <circle cx="162.5" cy="162.5" r="5" fill={secondColor} />
        <circle cx="162.5" cy="162.5" r="2.2" fill={innerDotColor} />
      </svg>
    </div>
  );
};

interface TickSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const DIGITAL_TICKS_FONT = '"Barlow", "San Francisco Display", -apple-system, BlinkMacSystemFont, sans-serif';

function buildRoundedRectTicks(
  width: number,
  height: number,
  inset: number,
  radius: number,
  tickLength: number,
  count = 60
): TickSegment[] {
  const left = inset;
  const right = width - inset;
  const top = inset;
  const bottom = height - inset;
  const r = Math.min(radius, (right - left) / 2, (bottom - top) / 2);
  const topLen = Math.max(0, right - left - 2 * r);
  const sideLen = Math.max(0, bottom - top - 2 * r);
  const arcLen = (Math.PI / 2) * r;
  const halfTop = topLen / 2;
  const perimeter = 2 * topLen + 2 * sideLen + 4 * arcLen;

  const sampleAt = (dist: number): { x: number; y: number; nx: number; ny: number } => {
    let d = ((dist % perimeter) + perimeter) % perimeter;

    if (d <= halfTop) {
      return { x: width / 2 + d, y: top, nx: 0, ny: 1 };
    }
    d -= halfTop;

    if (d <= arcLen) {
      const a = -Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
      const cx = right - r;
      const cy = top + r;
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, nx: -Math.cos(a), ny: -Math.sin(a) };
    }
    d -= arcLen;

    if (d <= sideLen) {
      return { x: right, y: top + r + d, nx: -1, ny: 0 };
    }
    d -= sideLen;

    if (d <= arcLen) {
      const a = (d / arcLen) * (Math.PI / 2);
      const cx = right - r;
      const cy = bottom - r;
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, nx: -Math.cos(a), ny: -Math.sin(a) };
    }
    d -= arcLen;

    if (d <= topLen) {
      return { x: right - r - d, y: bottom, nx: 0, ny: -1 };
    }
    d -= topLen;

    if (d <= arcLen) {
      const a = Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
      const cx = left + r;
      const cy = bottom - r;
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, nx: -Math.cos(a), ny: -Math.sin(a) };
    }
    d -= arcLen;

    if (d <= sideLen) {
      return { x: left, y: bottom - r - d, nx: 1, ny: 0 };
    }
    d -= sideLen;

    if (d <= arcLen) {
      const a = Math.PI + (d / arcLen) * (Math.PI / 2);
      const cx = left + r;
      const cy = top + r;
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, nx: -Math.cos(a), ny: -Math.sin(a) };
    }
    d -= arcLen;

    return { x: left + r + d, y: top, nx: 0, ny: 1 };
  };

  return Array.from({ length: count }, (_, idx) => {
    const p = sampleAt((idx / count) * perimeter);
    return {
      x1: p.x,
      y1: p.y,
      x2: p.x + p.nx * tickLength,
      y2: p.y + p.ny * tickLength,
    };
  });
}

export const DigitalTicksClockFace: React.FC<{
  now: Date;
  timeFormat: 12 | 24;
  dark?: boolean;
  wide?: boolean;
}> = ({ now, timeFormat, dark = false, wide = false }) => {
  const vbW = wide ? 420 : 200;
  const vbH = 200;
  const ticks = useMemo(
    () => buildRoundedRectTicks(vbW, vbH, 11, 34, 9.5, 60),
    [vbW, vbH]
  );

  const rawH = now.getHours();
  const isPM = rawH >= 12;
  const h = timeFormat === 12 ? (rawH % 12 || 12) : rawH;
  const hh = String(h).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const sec = now.getSeconds();
  const ampm = timeFormat === 12 ? (isPM ? 'PM' : 'AM') : '';

  const inkColor = dark ? '#ffffff' : '#0b0b0c';
  const baseOpacity = dark ? 0.22 : 0.2;
  const trailSpan = 34;

  return (
    <svg viewBox={`0 0 ${vbW} ${vbH}`} className="h-full w-full block">
      {ticks.map((tick, idx) => {
        const lag = (sec - idx + 60) % 60;
        let opacity = baseOpacity;
        if (lag === 0) {
          opacity = 0.96;
        } else if (lag < trailSpan) {
          const progress = 1 - lag / trailSpan;
          opacity = baseOpacity + (0.94 - baseOpacity) * Math.pow(progress, 1.8);
        }

        return (
          <line
            key={idx}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            stroke={inkColor}
            strokeOpacity={opacity}
            strokeWidth={2.6}
            strokeLinecap="round"
            style={{ transition: 'stroke-opacity 280ms ease-out' }}
          />
        );
      })}

      {ampm && (
        <text
          x={vbW / 2}
          y={46}
          fill={inkColor}
          fillOpacity={0.48}
          fontSize="14"
          fontWeight="600"
          fontFamily={MAC_SYSTEM_FONT}
          letterSpacing="0.08em"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {ampm}
        </text>
      )}

      <g transform={`translate(${vbW / 2} ${vbH / 2 + 2}) scale(${wide ? '0.96 1.14' : '0.88 1.16'})`}>
        <text
          x="0"
          y="0"
          fill={inkColor}
          fontSize={wide ? '86' : '66'}
          fontWeight="700"
          fontFamily={DIGITAL_TICKS_FONT}
          letterSpacing="-0.03em"
          textAnchor="middle"
          dominantBaseline="central"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {hh}
          <tspan dx="1" dy="-3">:</tspan>
          <tspan dx="1" dy="3">{mm}</tspan>
        </text>
      </g>
    </svg>
  );
};

export const ClockWidget: React.FC<ClockWidgetProps> = ({
  data,
  widthCells = 1,
  heightCells = 1,
  preview = false,
  onOpenModal,
}) => {
  const t = useT();
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const [now, setNow] = useState(() => new Date());

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const isWide = widthCells >= 2;
  const isLarge = widthCells >= 2 && heightCells >= 2;

  useEffect(() => {
    if (preview) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [preview]);

  const locale = lang === 'zh-CN' ? 'zh-CN' : 'en-US';
  const cityLabel = data.cityLabel?.trim() || t.clockLocalCity;

  const rawH = now.getHours();
  const isPM = rawH >= 12;
  const h = timeFormat === 12 ? (rawH % 12 || 12) : rawH;
  const hh = String(h).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ampm = timeFormat === 12 ? (isPM ? 'PM' : 'AM') : '';
  const dateStr = now.toLocaleDateString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  if (data.viewType === 'flip') {
    return (
      <div
        onClick={onOpenModal}
        className={`h-full w-full cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS}`}
      >
        <FlipClockDisplay
          now={now}
          timeFormat={timeFormat}
          compact
          showDate
          locale={locale}
          theme={isDark ? 'dark' : 'light'}
        />
      </div>
    );
  }

  if (data.viewType === 'digital-ticks') {
    const ticksSurfaceStyle: React.CSSProperties =
      surface === 'light'
        ? {
            ...surfaceStyle,
            backgroundColor: 'rgba(255, 255, 255, 0.94)',
          }
        : surfaceStyle;

    return (
      <div
        onClick={onOpenModal}
        style={ticksSurfaceStyle}
        className={`flex h-full w-full items-center justify-center cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS}`}
      >
        <DigitalTicksClockFace
          now={now}
          timeFormat={timeFormat}
          dark={isDark}
          wide={isWide && !isLarge}
        />
      </div>
    );
  }

  if (data.viewType === 'digital-1') {
    return (
      <div
        onClick={onOpenModal}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col justify-between px-[2.1vmin] py-[1.7vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
          isDark ? 'text-white' : 'text-[#1d1d1f]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`truncate text-[1.25vmin] font-semibold tracking-tight ${
              isDark ? 'text-white/75' : 'text-[#1d1d1f]/75'
            }`}
          >
            {cityLabel}
          </span>
          {ampm && (
            <span
              className={`shrink-0 rounded-full px-[0.8vmin] py-[0.15vmin] text-[1vmin] font-semibold ${
                isDark ? 'bg-white/12 text-white/80' : 'bg-black/6 text-[#1d1d1f]/70'
              }`}
            >
              {ampm}
            </span>
          )}
        </div>

        <div
          className={`flex items-baseline font-semibold leading-none tabular-nums tracking-tight ${
            isLarge ? 'text-[6.2vmin]' : isWide ? 'text-[5.2vmin]' : 'text-[3.7vmin]'
          }`}
        >
          <span>{hh}</span>
          <span className="mx-[0.2vmin] opacity-65">:</span>
          <span>{mm}</span>
          {isWide && (
            <>
              <span className="mx-[0.2vmin] opacity-65">:</span>
              <span className="font-normal opacity-75">{ss}</span>
            </>
          )}
        </div>

        <div
          className={`truncate text-[1.22vmin] font-medium ${
            isDark ? 'text-white/55' : 'text-[#8e8e93]'
          }`}
        >
          {dateStr}
        </div>
      </div>
    );
  }

  const renderDial = (compactDial: boolean) => {
    if (data.viewType === 'analog-1') {
      return <MacMinimalAnalogFace dark={isDark} compact={compactDial} />;
    }
    if (data.viewType === 'analog-2') {
      return <AppleWatchAnalogFace dark={isDark} compact={compactDial} />;
    }
    return <AppleClockAnalogFace dark={isDark} compact={compactDial} />;
  };

  if (isLarge) {
    return (
      <div
        onClick={onOpenModal}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col items-center justify-between px-[2.2vmin] py-[1.8vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
          isDark ? 'text-white' : 'text-[#1d1d1f]'
        }`}
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span
            className={`truncate text-[1.35vmin] font-semibold ${
              isDark ? 'text-white/75' : 'text-[#6e6e73]'
            }`}
          >
            {cityLabel}
          </span>
          <span
            className={`shrink-0 text-[1.25vmin] font-medium ${
              isDark ? 'text-white/55' : 'text-[#8e8e93]'
            }`}
          >
            {dateStr}
          </span>
        </div>

        <div className="flex flex-1 min-h-0 w-full items-center justify-center py-[0.5vmin]">
          <div className="flex h-full aspect-square items-center justify-center">
            {renderDial(false)}
          </div>
        </div>

        <div className="flex items-baseline gap-[0.5vmin] font-semibold leading-none tabular-nums tracking-tight">
          <span className="text-[2.8vmin]">
            {hh}:{mm}
          </span>
          <span className="text-[1.9vmin] font-normal opacity-70">:{ss}</span>
          {ampm && <span className="text-[1.25vmin] font-semibold opacity-70">{ampm}</span>}
        </div>
      </div>
    );
  }

  if (isWide) {
    return (
      <div
        onClick={onOpenModal}
        style={surfaceStyle}
        className={`flex h-full w-full items-center justify-between gap-[1.8vmin] px-[2.2vmin] py-[1.6vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
          isDark ? 'text-white' : 'text-[#1d1d1f]'
        }`}
      >
        <div className="flex h-full aspect-square shrink-0 items-center justify-center">
          {renderDial(false)}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[0.4vmin]">
          <span
            className={`truncate text-[1.35vmin] font-semibold ${
              isDark ? 'text-white/70' : 'text-[#8e8e93]'
            }`}
          >
            {cityLabel}
          </span>
          <div className="flex items-baseline gap-[0.5vmin] font-semibold leading-none tabular-nums tracking-tight">
            <span className={isLarge ? 'text-[4.6vmin]' : 'text-[3.8vmin]'}>
              {hh}:{mm}
            </span>
            {ampm && (
              <span className="text-[1.4vmin] font-semibold opacity-70">{ampm}</span>
            )}
          </div>
          <span
            className={`truncate text-[1.25vmin] font-medium ${
              isDark ? 'text-white/55' : 'text-[#8e8e93]'
            }`}
          >
            {dateStr}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      style={surfaceStyle}
      className={`flex h-full w-full items-center justify-center p-[0.8vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      {renderDial(true)}
    </div>
  );
};
