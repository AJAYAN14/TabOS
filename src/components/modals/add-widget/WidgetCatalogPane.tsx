import React from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Timer } from 'lucide-react';
import { useT } from '../../../i18n';
import { ClockWidget } from '../../widgets/ClockWidget';
import { SearchWidget } from '../../widgets/SearchWidget';
import { TodoWidget } from '../../widgets/TodoWidget';
import { NotepadWidget } from '../../widgets/NotepadWidget';
import { HabitsWidget } from '../../widgets/HabitsWidget';
import { ImageWidget } from '../../widgets/ImageWidget';
import { CountdownWidget } from '../../widgets/CountdownWidget';
import { WeatherIcon, WeatherWidget } from '../../widgets/WeatherWidget';
import { CalendarWidget } from '../../widgets/CalendarWidget';
import {
  getAppleMonthLabel,
  getAppleShortWeekday,
  getLunarDateInfo,
} from '../../../engine/calendar';
import { WIDGET_VARIANTS, type WidgetKey, type WidgetSlideVariant } from './constants';

interface WidgetCatalogPaneProps {
  lang: 'zh-CN' | 'en';
  openWidget: WidgetKey | null;
  slideIdx: number;
  cellSize: number;
  gap: number;
  pushingKey: string | null;
  onSelectWidget: (key: WidgetKey | null) => void;
  onChangeSlide: (updater: number | ((prev: number) => number)) => void;
  onAddWidget: (variant: WidgetSlideVariant, title: string) => void;
}

export const WidgetCatalogPane: React.FC<WidgetCatalogPaneProps> = ({
  lang,
  openWidget,
  slideIdx,
  cellSize,
  gap,
  pushingKey,
  onSelectWidget,
  onChangeSlide,
  onAddWidget,
}) => {
  const t = useT();

  const now = new Date();
  const catalogDay = now.getDate();
  const catalogWeekday = getAppleShortWeekday(now, lang);
  const catalogMonth =
    lang === 'zh-CN'
      ? getAppleMonthLabel(now, lang)
      : now.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
  const catalogLunarChars = Array.from(
    `${getLunarDateInfo(now).monthLabel}${getLunarDateInfo(now).dayLabel}`
  );

  const widgetCatalog: { key: WidgetKey; title: string; renderIcon: () => React.ReactNode }[] = [
    {
      key: 'calendar',
      title: t.calendarWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-[3px] rounded-[24%] bg-white pb-[2px] text-[#000000]"
          style={{
            fontFamily:
              'ui-rounded, "SF Pro Rounded", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
          }}
        >
          <div className="flex items-baseline justify-center gap-[3px] text-[10px] font-bold leading-none">
            <span className="text-[#ff3b30]">{catalogWeekday}</span>
            <span className="text-[#8e8e93]">{catalogMonth}</span>
          </div>
          <div className="flex items-center justify-center gap-[3px]">
            <span className="text-[31px] font-bold leading-[0.88] tracking-tight tabular-nums">
              {catalogDay}
            </span>
            {lang === 'zh-CN' && (
              <div className="flex flex-col items-center justify-center text-[7.5px] font-semibold leading-[1.06] text-[#1c1c1e]">
                {catalogLunarChars.map((ch, idx) => (
                  <span key={`${ch}-${idx}`}>{ch}</span>
                ))}
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'clock',
      title: t.clockWidget,
      renderIcon: () => (
        <img src="./static/svg/widgets/clock.svg" alt="" className="h-full w-full object-cover" />
      ),
    },
    {
      key: 'search',
      title: t.searchWidget,
      renderIcon: () => (
        <img src="./static/svg/widgets/search.svg" alt="" className="h-full w-full object-cover" />
      ),
    },
    {
      key: 'notepad',
      title: t.notepadWidget,
      renderIcon: () => (
        <img src="./static/svg/widgets/notes.svg" alt="" className="h-full w-full object-cover" />
      ),
    },
    {
      key: 'image',
      title: t.imageWidget,
      renderIcon: () => (
        <img src="./static/images/image-widget/1.svg" alt="" className="h-full w-full object-cover" />
      ),
    },
    {
      key: 'todo',
      title: t.todoWidget,
      renderIcon: () => (
        <div className="flex h-full w-full items-center justify-center rounded-[24%] bg-[#202328]">
          <div className="h-[46%] w-[46%] rounded-full border-[4px] border-[#777bf7]" />
        </div>
      ),
    },
    {
      key: 'habits',
      title: t.habitsWidget,
      renderIcon: () => (
        <div className="flex h-full w-full items-center justify-center gap-[10%] rounded-[24%] bg-[#202328] px-[22%]">
          <span className="h-[44%] w-[16%] rounded-full bg-[#e88358]" />
          <span className="h-[58%] w-[16%] rounded-full bg-[#0abde3]" />
          <span className="h-[36%] w-[16%] rounded-full bg-[#633fff]" />
        </div>
      ),
    },
    {
      key: 'countdown',
      title: t.countdownWidget,
      renderIcon: () => (
        <div className="flex h-full w-full items-center justify-center rounded-[24%] bg-[#202328] text-[#8b7cff]">
          <Timer className="h-[48%] w-[48%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'weather',
      title: t.weatherWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%]"
          style={{
            background: 'linear-gradient(180deg, #1b6bc2 0%, #3088d8 48%, #5aa9eb 100%)',
          }}
        >
          <WeatherIcon kind="partly-cloudy" className="h-[64%] w-[64%]" />
        </div>
      ),
    },
  ];

  const renderLivePreview = (variant: WidgetSlideVariant) => {
    const noop = () => {};
    switch (variant.data.type) {
      case 'clock':
        return <ClockWidget data={variant.data} onOpenModal={noop} />;
      case 'search':
        return <SearchWidget data={variant.data} onUpdate={noop} onOpenModal={noop} />;
      case 'notepad':
        return <NotepadWidget data={variant.data} widthCells={variant.w} onOpenModal={noop} />;
      case 'image':
        return <ImageWidget data={variant.data} onUpdate={noop} onOpenConfig={noop} />;
      case 'todo':
        return (
          <TodoWidget
            data={variant.data}
            widthCells={variant.w}
            heightCells={variant.h}
            onOpenModal={noop}
          />
        );
      case 'habits':
        return (
          <HabitsWidget
            data={variant.data}
            widthCells={variant.w}
            heightCells={variant.h}
            onOpenModal={noop}
          />
        );
      case 'countdown':
        return (
          <CountdownWidget
            data={variant.data}
            widthCells={variant.w}
            preview
            onUpdate={noop}
            onOpenModal={noop}
          />
        );
      case 'weather':
        return (
          <WeatherWidget
            data={variant.data}
            widthCells={variant.w}
            heightCells={variant.h}
            preview
            onUpdate={noop}
            onOpenModal={noop}
          />
        );
      case 'calendar':
        return (
          <CalendarWidget
            data={variant.data}
            widthCells={variant.w}
            heightCells={variant.h}
            preview
            onOpenModal={noop}
          />
        );
      default:
        return null;
    }
  };

  if (!openWidget) {
    return (
      <div className="flex-1 overflow-y-auto px-8 py-5">
        <div className="grid grid-cols-4 gap-[4vmin]">
          {widgetCatalog.map((w) => (
            <button
              key={w.key}
              type="button"
              onClick={() => {
                onSelectWidget(w.key);
                onChangeSlide(0);
              }}
              className="flex flex-col items-center gap-2.5 cursor-pointer group focus:outline-none"
            >
              <div className="flex h-[10vmin] w-[10vmin] min-h-[72px] min-w-[72px] items-center justify-center rounded-[24%] bg-white shadow-[0_6px_20px_rgba(15,23,42,0.08)] group-hover:scale-105 transition overflow-hidden">
                {w.renderIcon()}
              </div>
              <span className="text-[13px] font-medium text-[#363636]">{w.title}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const activeVariants = WIDGET_VARIANTS[openWidget];
  const currentVariant = activeVariants[slideIdx] ?? activeVariants[0];
  if (!currentVariant) return null;

  const currentTitle = widgetCatalog.find((w) => w.key === openWidget)?.title || t.widgets;

  return (
    <div
      className="flex flex-1 flex-col items-center justify-between px-8 py-7"
      onWheel={(e) => {
        if (activeVariants.length <= 1) return;
        if (e.deltaY > 15) onChangeSlide((i) => (i + 1) % activeVariants.length);
        else if (e.deltaY < -15)
          onChangeSlide((i) => (i - 1 + activeVariants.length) % activeVariants.length);
      }}
    >
      <div className="relative flex w-full items-center justify-center">
        <button
          type="button"
          onClick={() => onSelectWidget(null)}
          aria-label={lang === 'zh-CN' ? '返回' : 'Back'}
          className="absolute left-0 flex h-8 w-8 items-center justify-center rounded-xl bg-white text-[#555b70] hover:bg-slate-100 shadow-sm transition cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h3 className="text-lg font-semibold text-[#363636]">{currentTitle}</h3>
      </div>

      <div className="relative flex w-full flex-1 items-center justify-center">
        {activeVariants.length > 1 && (
          <button
            type="button"
            onClick={() =>
              onChangeSlide((i) => (i - 1 + activeVariants.length) % activeVariants.length)
            }
            className="absolute left-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#6946ff] shadow cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        <div
          className={`pointer-events-none flex items-center justify-center ${
            pushingKey === 'slider-preview' ? 'push-animation' : ''
          }`}
          style={{
            width: `${currentVariant.w * cellSize + (currentVariant.w - 1) * gap}px`,
            height: `${currentVariant.h * cellSize + (currentVariant.h - 1) * gap}px`,
            transform: 'scale(0.75)',
          }}
        >
          {renderLivePreview(currentVariant)}
        </div>

        {activeVariants.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeSlide((i) => (i + 1) % activeVariants.length)}
            className="absolute right-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#6946ff] shadow cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="flex flex-col items-center gap-4">
        {activeVariants.length > 1 && (
          <div className="flex items-center gap-2">
            {activeVariants.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onChangeSlide(idx)}
                className={`h-2 w-2 rounded-full transition cursor-pointer ${
                  idx === slideIdx ? 'bg-[#6946ff] scale-125' : 'bg-slate-300'
                }`}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => onAddWidget(currentVariant, currentTitle)}
          className="rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-8 py-2.5 text-sm font-medium text-white transition cursor-pointer"
        >
          {t.addWidget}
        </button>
      </div>
    </div>
  );
};
