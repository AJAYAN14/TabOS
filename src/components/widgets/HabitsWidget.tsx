import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { HabitItem, HabitsWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';

interface HabitsWidgetProps {
  data: HabitsWidgetData;
  widthCells: number;
  heightCells: number;
  onOpenModal: () => void;
}

const EmptyHabitCard: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <div
    onClick={onClick}
    className="flex h-full w-full items-center justify-center rounded-[3vmin] bg-[#202328] cursor-pointer select-none"
  >
    <div className="flex h-[5.2vmin] w-[5.2vmin] items-center justify-center rounded-[1.3vmin] bg-[#26282e] text-[#474d59]">
      <Plus className="h-[2.6vmin] w-[2.6vmin] stroke-[2.2]" />
    </div>
  </div>
);

export const HabitsWidget: React.FC<HabitsWidgetProps> = ({
  data,
  widthCells,
  heightCells,
  onOpenModal,
}) => {
  const habits = useAppStore((s) => s.habits);
  const [slideIdx, setSlideIdx] = useState(0);

  const is2x1Slider = widthCells === 2 && heightCells === 1 && data.name === 'slider';
  const is2x1List = widthCells === 2 && heightCells === 1 && data.name !== 'slider';
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const sliderChunks: HabitItem[][] = [];
  const capped = habits.slice(0, 9);
  for (let i = 0; i < capped.length; i += 3) {
    sliderChunks.push(capped.slice(i, i + 3));
  }

  useEffect(() => {
    if (!is2x1Slider || sliderChunks.length <= 1) return;
    const id = setInterval(() => {
      setSlideIdx((i) => (i + 1) % sliderChunks.length);
    }, 7000);
    return () => clearInterval(id);
  }, [is2x1Slider, sliderChunks.length]);

  useEffect(() => {
    if (slideIdx >= sliderChunks.length) setSlideIdx(0);
  }, [sliderChunks.length, slideIdx]);

  if (habits.length === 0) {
    return <EmptyHabitCard onClick={onOpenModal} />;
  }

  if (is2x1Slider) {
    const chunk = sliderChunks[slideIdx] ?? sliderChunks[0] ?? [];
    return (
      <div
        onClick={onOpenModal}
        onWheel={(e) => {
          if (sliderChunks.length <= 1) return;
          e.stopPropagation();
          if (e.deltaY > 10) setSlideIdx((i) => (i + 1) % sliderChunks.length);
          else if (e.deltaY < -10) setSlideIdx((i) => (i - 1 + sliderChunks.length) % sliderChunks.length);
        }}
        className="flex h-full w-full flex-col justify-between rounded-[3vmin] bg-[#202328] p-[2vmin] cursor-pointer select-none overflow-hidden"
      >
        <div className="grid flex-1 grid-cols-3 gap-[1.6vmin] items-center">
          {chunk.map((h) => (
            <div
              key={h.id}
              className="flex aspect-square w-full items-center justify-center rounded-[2.2vmin]"
              style={{ backgroundColor: h.color }}
            >
              <img src={h.icon} alt={h.title} className="w-1/2 h-1/2 object-contain opacity-70" />
            </div>
          ))}
        </div>

        {sliderChunks.length > 1 && (
          <div
            className="mt-[1vmin] flex items-center justify-center gap-[0.8vmin]"
            onClick={(e) => e.stopPropagation()}
          >
            {sliderChunks.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSlideIdx(idx)}
                className={`h-[0.7vmin] w-[0.7vmin] rounded-full transition cursor-pointer ${
                  idx === slideIdx ? 'bg-[#6946ff] scale-125' : 'bg-white/30'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (is2x1List) {
    return (
      <div
        onClick={onOpenModal}
        className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[1.2vmin] rounded-[3vmin] bg-[#202328] p-[1.6vmin] cursor-pointer select-none overflow-hidden"
      >
        {habits.slice(0, 4).map((h) => (
          <div
            key={h.id}
            className="flex items-center gap-[1.2vmin] rounded-[2vmin] bg-[#26282e] p-[0.8vmin] overflow-hidden"
          >
            <div
              className="flex h-full aspect-square shrink-0 items-center justify-center rounded-[1.4vmin]"
              style={{ backgroundColor: h.color }}
            >
              <img src={h.icon} alt="" className="w-1/2 h-1/2 object-contain opacity-70" />
            </div>
            <span className="line-clamp-2 text-[1.25vmin] leading-tight text-white/90">
              {h.title}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (is2x2) {
    return (
      <div
        onClick={onOpenModal}
        className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[1.8vmin] rounded-[3vmin] bg-[#202328] p-[2.2vmin] cursor-pointer select-none overflow-hidden"
      >
        {habits.slice(0, 4).map((h) => (
          <div
            key={h.id}
            className="flex flex-col items-center justify-center gap-[1.2vmin] rounded-[2.2vmin] bg-[#26282e] p-[1.6vmin]"
          >
            <div
              className="flex h-[6.5vmin] w-[6.5vmin] items-center justify-center rounded-[1.8vmin]"
              style={{ backgroundColor: h.color }}
            >
              <img src={h.icon} alt="" className="w-1/2 h-1/2 object-contain opacity-70" />
            </div>
            <span className="w-full truncate text-center text-[1.45vmin] text-white/90">
              {h.title}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[1.1vmin] rounded-[3vmin] bg-[#202328] p-[1.5vmin] cursor-pointer select-none overflow-hidden"
    >
      {habits.slice(0, 4).map((h) => (
        <div
          key={h.id}
          className="flex items-center justify-center rounded-[1.6vmin]"
          style={{ backgroundColor: h.color }}
        >
          <img src={h.icon} alt="" className="w-1/2 h-1/2 object-contain opacity-70" />
        </div>
      ))}
    </div>
  );
};
