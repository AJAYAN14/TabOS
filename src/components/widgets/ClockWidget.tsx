import React, { useEffect, useRef, useState } from 'react';
import type { ClockData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { FlipClockDisplay } from './FlipClockDisplay';

interface ClockWidgetProps {
  data: ClockData;
  onOpenModal?: () => void;
}

/** Exact Tabrr Analog (dark neumorphic / white flat) using clock-mask.png */
const ClassicAnalogFace: React.FC<{ now: Date; white?: boolean }> = ({ now, white = false }) => {
  const secDeg = now.getSeconds() * 6;
  const minDeg = now.getMinutes() * 6 + now.getSeconds() * 0.1;
  const hrDeg = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;

  return (
    <div
      className="flex h-full w-full items-center justify-center rounded-[3vmin]"
      style={{ backgroundColor: white ? '#ffffff' : '#1e1f26' }}
    >
      <div
        className="relative rounded-full bg-contain bg-center bg-no-repeat"
        style={{
          width: white ? '94%' : '82%',
          height: white ? '94%' : '82%',
          backgroundImage: 'url("./static/images/clock-mask.png")',
          boxShadow: white
            ? 'none'
            : '0 -10px 15px rgba(255,255,255,0.05), inset 0 -10px 15px rgba(255,255,255,0.05), 0 10px 15px rgba(0,0,0,0.35), inset 0 10px 15px rgba(0,0,0,0.35)',
        }}
      >
        {/* Hour hand */}
        <div
          className="absolute left-1/2 top-1/2 origin-bottom rounded-full"
          style={{
            width: '4%',
            height: '24%',
            backgroundColor: white ? '#888888' : '#cccccc',
            transform: `translate(-50%, -100%) rotate(${hrDeg}deg)`,
          }}
        />
        {/* Minute hand */}
        <div
          className="absolute left-1/2 top-1/2 origin-bottom rounded-full"
          style={{
            width: '3%',
            height: '33%',
            backgroundColor: white ? '#888888' : '#cccccc',
            transform: `translate(-50%, -100%) rotate(${minDeg}deg)`,
          }}
        />
        {/* Second hand */}
        <div
          className="absolute left-1/2 top-1/2 origin-bottom rounded-full bg-red-500"
          style={{
            width: '1.5%',
            height: '38%',
            transform: `translate(-50%, -100%) rotate(${secDeg}deg)`,
          }}
        />
        {/* Center dot */}
        <div
          className="absolute left-1/2 top-1/2 h-[7%] w-[7%] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ backgroundColor: white ? '#888888' : '#cccccc' }}
        />
      </div>
    </div>
  );
};

const AppleWatchStaticDial: React.FC = React.memo(() => (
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
            fill="#8e8e93"
            fontSize="13"
            fontWeight="500"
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
          stroke="#636366"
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
          fill="#ffffff"
          fontSize="34"
          fontWeight="500"
          fontFamily="Helvetica, Arial, sans-serif"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {num}
        </text>
      );
    })}
  </>
));

const AppleWatchAnalogFace: React.FC = () => {
  const hourRef = useRef<SVGGElement>(null);
  const minRef = useRef<SVGGElement>(null);
  const secRef = useRef<SVGGElement>(null);

  useEffect(() => {
    let rafId = 0;

    const applyHands = () => {
      const now = new Date();
      const sec = now.getSeconds() + now.getMilliseconds() / 1000;
      const min = now.getMinutes() + sec / 60;
      const hr = (now.getHours() % 12) + min / 60;

      hourRef.current?.setAttribute('transform', `rotate(${hr * 30} 162.5 162.5)`);
      minRef.current?.setAttribute('transform', `rotate(${min * 6} 162.5 162.5)`);
      secRef.current?.setAttribute('transform', `rotate(${sec * 6} 162.5 162.5)`);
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
  }, []);

  const init = new Date();
  const initSec = init.getSeconds() + init.getMilliseconds() / 1000;
  const initMin = init.getMinutes() + initSec / 60;
  const initHr = (init.getHours() % 12) + initMin / 60;

  return (
    <div className="flex h-full w-full items-center justify-center rounded-[3vmin] bg-black overflow-hidden">
      <svg viewBox="0 0 325 325" className="h-[94%] w-[94%]">
        <AppleWatchStaticDial />

        <g ref={hourRef} transform={`rotate(${initHr * 30} 162.5 162.5)`}>
          <line x1="162.5" y1="162.5" x2="162.5" y2="128" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
          <line x1="162.5" y1="132" x2="162.5" y2="88" stroke="#ffffff" strokeWidth="10" strokeLinecap="round" />
        </g>

        <g ref={minRef} transform={`rotate(${initMin * 6} 162.5 162.5)`}>
          <line x1="162.5" y1="162.5" x2="162.5" y2="128" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
          <line x1="162.5" y1="132" x2="162.5" y2="46" stroke="#ffffff" strokeWidth="9" strokeLinecap="round" />
        </g>

        <g ref={secRef} transform={`rotate(${initSec * 6} 162.5 162.5)`}>
          <line x1="162.5" y1="186" x2="162.5" y2="30" stroke="#fa9f22" strokeWidth="3" strokeLinecap="round" />
        </g>

        <circle cx="162.5" cy="162.5" r="8" fill="#ffffff" />
        <circle cx="162.5" cy="162.5" r="5" fill="#fa9f22" />
        <circle cx="162.5" cy="162.5" r="2.2" fill="#000000" />
      </svg>
    </div>
  );
};

export const ClockWidget: React.FC<ClockWidgetProps> = ({ data, onOpenModal }) => {
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const clockColor = useAppStore((s) => s.settings.clockWidgetFontColor);
  const lang = useAppStore((s) => s.settings.lang);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (data.viewType === 'analog-2') return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [data.viewType]);

  const locale = lang === 'zh-CN' ? 'zh-CN' : 'en-US';

  if (data.viewType === 'analog' || data.viewType === 'analog-1') {
    return (
      <div
        onClick={onOpenModal}
        className="h-full w-full cursor-pointer select-none overflow-hidden rounded-[3vmin]"
      >
        <ClassicAnalogFace now={now} white={data.viewType === 'analog-1'} />
      </div>
    );
  }

  if (data.viewType === 'analog-2') {
    return (
      <div
        onClick={onOpenModal}
        className="h-full w-full cursor-pointer select-none overflow-hidden rounded-[3vmin]"
      >
        <AppleWatchAnalogFace />
      </div>
    );
  }

  if (data.viewType === 'flip') {
    return (
      <div
        onClick={onOpenModal}
        className="h-full w-full cursor-pointer select-none overflow-hidden rounded-[3vmin]"
      >
        <FlipClockDisplay
          now={now}
          timeFormat={timeFormat}
          textColor={clockColor}
          compact
          showDate
          locale={locale}
        />
      </div>
    );
  }

  // digital-1: Exact Tabrr transparent background, Barlow thin HH:MM:SS + full date below
  const rawH = now.getHours();
  const isPM = rawH >= 12;
  const h = timeFormat === 12 ? (rawH % 12 || 12) : rawH;
  const hh = String(h).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ampm = timeFormat === 12 ? (isPM ? 'PM' : 'AM') : '';
  const dateStr = now.toLocaleDateString(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div
      onClick={onOpenModal}
      className="flex h-full w-full flex-col items-center justify-center cursor-pointer select-none bg-transparent"
      style={{ color: clockColor, fontFamily: '"Barlow", sans-serif' }}
    >
      <div className="flex items-baseline font-thin leading-none text-[7.5vmin]">
        <span>{hh}</span>
        <span className="mx-[0.3vmin]">:</span>
        <span>{mm}</span>
        <span className="mx-[0.3vmin]">:</span>
        <span>{ss}</span>
      </div>
      <div className="mt-[0.8vmin] text-[1.7vmin] font-light opacity-90">
        {ampm ? `${ampm}, ` : ''}
        {dateStr}
      </div>
    </div>
  );
};

interface ClockWidgetModalProps {
  open: boolean;
  onClose: () => void;
}

/** Exact Tabrr ClockWidgetModal: 140vmin x 54vmin translucent frosted bar, DAY : HOURS : MINUTES : SECONDS + single top-right color picker */
export const ClockWidgetModal: React.FC<ClockWidgetModalProps> = ({ open, onClose }) => {
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const clockColor = useAppStore((s) => s.settings.clockWidgetFontColor);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!open) return;
    registerModal();
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(id);
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, onClose, registerModal, unregisterModal]);

  if (!open) return null;

  const dayCode = now
    .toLocaleDateString('en-US', { weekday: 'short' })
    .slice(0, 2)
    .toUpperCase();
  const rawH = now.getHours();
  const isPM = rawH >= 12;
  const h = timeFormat === 12 ? (rawH % 12 || 12) : rawH;
  const hh = String(h).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ampm = timeFormat === 12 ? (isPM ? 'PM' : 'AM') : '';

  const Separator = () => (
    <div className="flex flex-col items-center justify-center gap-[3.2vmin] pb-[4vmin]">
      <span className="h-[1.2vmin] w-[1.2vmin] rounded-full bg-current opacity-85" />
      <span className="h-[1.2vmin] w-[1.2vmin] rounded-full bg-current opacity-85" />
    </div>
  );

  const cols = [
    { val: dayCode, label: 'DAY' },
    { val: hh, label: 'HOURS' },
    { val: mm, label: 'MINUTES' },
    { val: ss, label: 'SECONDS' },
  ];

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/15 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="animate-fade relative flex w-[140vmin] h-[54vmin] max-w-[94vw] max-h-[80vh] items-center justify-center rounded-[5vmin] bg-black/10 backdrop-blur-[5px] select-none"
        style={{ color: clockColor, fontFamily: '"Barlow", sans-serif' }}
      >
        {/* Single top-right circular ColorPicker trigger (3.6vmin) */}
        <label
          className="absolute right-[3vmin] top-[3vmin] h-[3.6vmin] w-[3.6vmin] rounded-full border-2 border-white/70 cursor-pointer overflow-hidden shadow"
          style={{ backgroundColor: clockColor }}
        >
          <input
            type="color"
            value={clockColor}
            onChange={(e) => updateSettings({ clockWidgetFontColor: e.target.value })}
            className="opacity-0 h-full w-full cursor-pointer"
          />
        </label>

        <div className="flex items-center justify-center gap-[4vmin]">
          {cols.map((col, idx) => (
            <React.Fragment key={col.label}>
              <div className="flex flex-col items-center">
                <span className="text-[20vmin] font-thin leading-none tracking-tight">
                  {col.val}
                </span>
                <span className="mt-[2vmin] text-[2.4vmin] font-light tracking-[0.2em] opacity-80">
                  {col.label}
                </span>
              </div>
              {idx < cols.length - 1 && <Separator />}
            </React.Fragment>
          ))}
        </div>

        {ampm && (
          <span className="absolute right-[3.5vmin] bottom-[3vmin] text-[3.4vmin] font-light opacity-90">
            {ampm}
          </span>
        )}
      </div>
    </div>
  );
};
