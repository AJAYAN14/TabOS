import React, { useEffect, useRef, useState } from 'react';

interface FlipPieceProps {
  value: string;
  compact?: boolean;
  textColor?: string;
}

const FlipPiece: React.FC<FlipPieceProps> = ({ value, compact = false, textColor }) => {
  const [prev, setPrev] = useState(value);
  const [flipping, setFlipping] = useState(false);
  const lastRef = useRef(value);

  useEffect(() => {
    if (value !== lastRef.current) {
      setPrev(lastRef.current);
      lastRef.current = value;
      setFlipping(true);
      const t = setTimeout(() => setFlipping(false), 600);
      return () => clearTimeout(t);
    }
  }, [value]);

  const cardSizeClass = compact
    ? 'h-[6.5vmin] w-[6.5vmin] text-[4.2vmin] rounded-[1vmin]'
    : 'h-[26vmin] w-[24vmin] text-[18vmin] rounded-[2.2vmin]';

  return (
    <div
      className={`flip-clock-piece relative select-none font-bold leading-none ${cardSizeClass}`}
      style={{
        fontFamily: '"Barlow", sans-serif',
        color: textColor || '#ffffff',
      }}
    >
      {/* Static upper half (current value) */}
      <div className="absolute inset-x-0 top-0 h-1/2 overflow-hidden rounded-t-[inherit] bg-[#1b1b1b] border-b border-black/70">
        <span className="flex h-[200%] w-full items-center justify-center">{value}</span>
      </div>

      {/* Static lower half (prev while flipping, else current) */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 overflow-hidden rounded-b-[inherit] bg-[#222222]">
        <span className="flex h-[200%] -translate-y-1/2 w-full items-center justify-center">
          {flipping ? prev : value}
        </span>
      </div>

      {/* Animated top flap (previous value folding down) */}
      {flipping && (
        <div
          key={`top-${value}`}
          className="flip-top-anim absolute inset-x-0 top-0 h-1/2 origin-bottom overflow-hidden rounded-t-[inherit] bg-[#1b1b1b] border-b border-black/70"
        >
          <span className="flex h-[200%] w-full items-center justify-center">{prev}</span>
        </div>
      )}

      {/* Animated bottom flap (new value unfolding down) */}
      {flipping && (
        <div
          key={`bot-${value}`}
          className="flip-bottom-anim absolute inset-x-0 bottom-0 h-1/2 origin-top overflow-hidden rounded-b-[inherit] bg-[#222222]"
        >
          <span className="flex h-[200%] -translate-y-1/2 w-full items-center justify-center">
            {value}
          </span>
        </div>
      )}
    </div>
  );
};

interface FlipClockDisplayProps {
  now: Date;
  timeFormat: 12 | 24;
  textColor?: string;
  compact?: boolean;
  showDate?: boolean;
  locale?: string;
}

export const FlipClockDisplay: React.FC<FlipClockDisplayProps> = ({
  now,
  timeFormat,
  textColor = '#FFFFFF',
  compact = false,
  showDate = false,
  locale = 'en-US',
}) => {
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
      className={`flex h-full w-full flex-col items-center justify-center bg-black ${
        compact ? 'gap-[0.9vmin] px-[1.2vmin]' : 'gap-[3vmin]'
      }`}
      style={{ color: textColor }}
    >
      {showDate && (
        <div
          className={compact ? 'text-[1.4vmin] font-normal opacity-90' : 'text-[2.6vmin] font-light opacity-90'}
          style={{ fontFamily: '"Barlow", sans-serif' }}
        >
          {ampm ? `${ampm}, ` : ''}
          {dateStr}
        </div>
      )}

      {/* Exact Tabrr Flip: 3 cards (Hours, Minutes, Seconds), NO colons */}
      <div className={`relative flex items-center justify-center ${compact ? 'gap-[1vmin]' : 'gap-[3vmin]'}`}>
        <FlipPiece value={hh} compact={compact} textColor={textColor} />
        <FlipPiece value={mm} compact={compact} textColor={textColor} />
        <FlipPiece value={ss} compact={compact} textColor={textColor} />
        {!showDate && ampm && (
          <span
            className="absolute right-[-6vmin] bottom-[1vmin] text-[3vmin] font-semibold"
            style={{ fontFamily: '"Barlow", sans-serif', color: textColor }}
          >
            {ampm}
          </span>
        )}
      </div>
    </div>
  );
};
