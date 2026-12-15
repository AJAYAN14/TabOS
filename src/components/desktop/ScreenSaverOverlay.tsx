import React, { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { BackgroundLayer } from './BackgroundLayer';
import { FlipClockDisplay } from '../widgets/FlipClockDisplay';

export const ScreenSaverOverlay: React.FC = () => {
  const ss = useAppStore((s) => s.settings.screenSaver);
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const lang = useAppStore((s) => s.settings.lang);
  const openModalCount = useAppStore((s) => s.openModalCount);
  const active = useAppStore((s) => s.screensaverActive);
  const setActive = useAppStore((s) => s.setScreensaverActive);

  const [now, setNow] = useState(() => new Date());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMoveRef = useRef(0);
  const openModalCountRef = useRef(openModalCount);
  openModalCountRef.current = openModalCount;

  useEffect(() => {
    const resetTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (!ss.enabled) return;
      timerRef.current = setTimeout(() => {
        if (openModalCountRef.current === 0) {
          setActive(true);
        }
      }, ss.delaySec * 1000);
    };

    const onActivity = () => {
      const nowTs = Date.now();
      if (nowTs - lastMoveRef.current < 100) return;
      lastMoveRef.current = nowTs;
      resetTimer();
    };

    resetTimer();
    document.addEventListener('mousemove', onActivity);
    document.addEventListener('mousedown', onActivity);
    document.addEventListener('keydown', onActivity);
    document.addEventListener('wheel', onActivity, { passive: true });
    document.addEventListener('touchstart', onActivity, { passive: true });

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      document.removeEventListener('mousemove', onActivity);
      document.removeEventListener('mousedown', onActivity);
      document.removeEventListener('keydown', onActivity);
      document.removeEventListener('wheel', onActivity);
      document.removeEventListener('touchstart', onActivity);
    };
  }, [ss.enabled, ss.delaySec, setActive]);

  useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    const onKeyExit = () => setActive(false);
    window.addEventListener('keydown', onKeyExit);
    return () => {
      clearInterval(id);
      window.removeEventListener('keydown', onKeyExit);
    };
  }, [active, setActive]);

  if (!active) return null;

  const rawH = now.getHours();
  const isPM = rawH >= 12;
  const displayH = timeFormat === 12 ? (rawH % 12 || 12) : rawH;
  const hh = String(displayH).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const sec = String(now.getSeconds()).padStart(2, '0');
  const ampm = timeFormat === 12 ? (isPM ? 'PM' : 'AM') : '';
  const locale = lang === 'zh-CN' ? 'zh-CN' : 'en-US';
  const dateStr = now.toLocaleDateString(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div
      onClick={() => setActive(false)}
      className="fixed inset-0 z-[1000] flex flex-col items-center justify-center cursor-pointer select-none animate-fade-slow"
      style={{ color: ss.fontColor }}
    >
      {ss.style === 'flip' ? (
        <FlipClockDisplay
          now={now}
          timeFormat={timeFormat}
          textColor={ss.fontColor}
          locale={locale}
        />
      ) : (
        <div className="relative flex h-full w-full flex-col items-center justify-center">
          {/* Exact Tabrr Digital ScreenSaver: renders user's actual desktop Background */}
          <BackgroundLayer className="!z-0" />
          <div className="relative z-10 flex flex-col items-center">
            <div
              className="flex items-baseline font-thin tracking-tight leading-none"
              style={{ fontFamily: '"Barlow", sans-serif', fontSize: '18vmin' }}
            >
              {[hh[0], hh[1], ':', mm[0], mm[1], ':', sec[0], sec[1]].map((ch, idx) => (
                <span
                  key={idx}
                  className={ch === ':' ? 'w-[4vmin] text-center' : 'w-[9.5vmin] text-center'}
                >
                  {ch}
                </span>
              ))}
              {ampm && (
                <span className="ml-[2vmin] text-[4vmin] font-light">{ampm}</span>
              )}
            </div>
            <div
              className="mt-[2.5vmin] text-[3.2vmin] font-light opacity-90"
              style={{ fontFamily: '"Barlow", sans-serif' }}
            >
              {dateStr}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
