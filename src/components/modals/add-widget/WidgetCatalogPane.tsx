import React, { Suspense, lazy } from 'react';
import {
  AppWindow,
  ArrowLeft,
  BarChart3,
  Bookmark,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Download,
  History,
  Languages,
  Layers,
  Rss,
  Search,
  Timer,
  Zap,
} from 'lucide-react';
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

const ShortcutsWidget = lazy(() =>
  import('../../widgets/ShortcutsWidget').then((m) => ({ default: m.ShortcutsWidget }))
);
const AudioWidget = lazy(() =>
  import('../../widgets/AudioWidget').then((m) => ({ default: m.AudioWidget }))
);
const CalculatorWidget = lazy(() =>
  import('../../widgets/CalculatorWidget').then((m) => ({ default: m.CalculatorWidget }))
);
const RssWidget = lazy(() =>
  import('../../widgets/RssWidget').then((m) => ({ default: m.RssWidget }))
);
const TabsWidget = lazy(() =>
  import('../../widgets/TabsWidget').then((m) => ({ default: m.TabsWidget }))
);
const HistoryWidget = lazy(() =>
  import('../../widgets/HistoryWidget').then((m) => ({ default: m.HistoryWidget }))
);
const BookmarkFolderWidget = lazy(() =>
  import('../../widgets/BookmarkFolderWidget').then((m) => ({
    default: m.BookmarkFolderWidget,
  }))
);
const ScreenTimeWidget = lazy(() =>
  import('../../widgets/ScreenTimeWidget').then((m) => ({ default: m.ScreenTimeWidget }))
);
const DownloadsWidget = lazy(() =>
  import('../../widgets/DownloadsWidget').then((m) => ({ default: m.DownloadsWidget }))
);
const TranslateWidget = lazy(() =>
  import('../../widgets/TranslateWidget').then((m) => ({ default: m.TranslateWidget }))
);
const WidgetStack = lazy(() =>
  import('../../widgets/WidgetStack').then((m) => ({ default: m.WidgetStack }))
);
import { MAC_ROUNDED_FONT } from '../../widgets/widgetTheme';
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

export const renderWidgetLivePreview = (variant: WidgetSlideVariant): React.ReactNode => {
  const noop = () => {};
  switch (variant.data.type) {
    case 'clock':
      return (
        <ClockWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'search':
      return <SearchWidget data={variant.data} onUpdate={noop} onOpenModal={noop} />;
    case 'notepad':
      return (
        <NotepadWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'image':
      return (
        <ImageWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onUpdate={noop}
          onOpenConfig={noop}
        />
      );
    case 'todo':
      return (
        <TodoWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'habits':
      return (
        <HabitsWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'countdown':
      return (
        <CountdownWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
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
    case 'shortcuts':
      return (
        <ShortcutsWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'audio':
      return (
        <AudioWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'calculator':
      return (
        <CalculatorWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'rss':
      return (
        <RssWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'tabs':
      return (
        <TabsWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
        />
      );
    case 'history':
      return (
        <HistoryWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
        />
      );
    case 'bookmarks-folder':
      return (
        <BookmarkFolderWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onOpenModal={noop}
        />
      );
    case 'screen-time':
      return (
        <ScreenTimeWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
        />
      );
    case 'downloads':
      return (
        <DownloadsWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
        />
      );
    case 'translate':
      return (
        <TranslateWidget
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
        />
      );
    case 'stack':
      return (
        <WidgetStack
          data={variant.data}
          widthCells={variant.w}
          heightCells={variant.h}
          preview
          onChangeIndex={noop}
          renderChild={(child) =>
            renderWidgetLivePreview({ w: variant.w, h: variant.h, data: child })
          }
        />
      );
    default:
      return null;
  }
};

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
              'ui-rounded, "SF Pro Rounded", "San Francisco Display", "San Francisco Text", "SF Pro Display", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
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
        <div className="flex h-full w-full items-center justify-center rounded-[24%] bg-[#1c1c1e] p-[12%]">
          <div className="relative flex h-full w-full items-center justify-center rounded-full bg-white">
            <span className="absolute top-[18%] h-[30%] w-[2.5px] rounded-full bg-[#1c1c1e] origin-bottom" />
            <span className="absolute top-[26%] left-1/2 h-[24%] w-[2px] rounded-full bg-[#ff9500] origin-bottom rotate-[55deg]" />
            <span className="h-[10%] w-[10%] rounded-full bg-[#ff3b30]" />
          </div>
        </div>
      ),
    },
    {
      key: 'search',
      title: t.searchWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%]"
          style={{
            background: 'linear-gradient(180deg, #5ac8fa 0%, #007aff 100%)',
          }}
        >
          <Search className="h-[48%] w-[48%] text-white stroke-[2.4]" />
        </div>
      ),
    },
    {
      key: 'notepad',
      title: t.notepadWidget,
      renderIcon: () => (
        <div className="flex h-full w-full flex-col overflow-hidden rounded-[24%] bg-white">
          <div
            className="h-[28%] w-full shrink-0"
            style={{ background: 'linear-gradient(180deg, #ffd60a 0%, #ff9f0a 100%)' }}
          />
          <div className="flex flex-1 flex-col justify-center gap-[15%] px-[18%]">
            <span className="h-[7%] w-full rounded-full bg-[#e5e5ea]" />
            <span className="h-[7%] w-[82%] rounded-full bg-[#e5e5ea]" />
            <span className="h-[7%] w-[64%] rounded-full bg-[#e5e5ea]" />
          </div>
        </div>
      ),
    },
    {
      key: 'image',
      title: t.imageWidget,
      renderIcon: () => (
        <img src="./static/images/image-widget/1.svg" alt="" className="h-full w-full object-cover rounded-[24%]" />
      ),
    },
    {
      key: 'todo',
      title: t.todoWidget,
      renderIcon: () => (
        <div className="flex h-full w-full flex-col justify-center gap-[13%] rounded-[24%] bg-white px-[20%]">
          <div className="flex items-center gap-[14%]">
            <span className="h-[13%] aspect-square rounded-full bg-[#007aff]" />
            <span className="h-[9%] flex-1 rounded-full bg-[#d1d1d6]" />
          </div>
          <div className="flex items-center gap-[14%]">
            <span className="h-[13%] aspect-square rounded-full bg-[#ff3b30]" />
            <span className="h-[9%] flex-1 rounded-full bg-[#d1d1d6]" />
          </div>
          <div className="flex items-center gap-[14%]">
            <span className="h-[13%] aspect-square rounded-full bg-[#ff9500]" />
            <span className="h-[9%] flex-1 rounded-full bg-[#d1d1d6]" />
          </div>
        </div>
      ),
    },
    {
      key: 'habits',
      title: t.habitsWidget,
      renderIcon: () => (
        <div className="flex h-full w-full flex-col justify-center gap-[12%] rounded-[24%] bg-[#f2f2f7] px-[18%]">
          <div className="flex items-center gap-[12%]">
            <CheckCircle2 className="h-[20%] w-[20%] text-[#34c759]" />
            <span className="h-[9%] flex-1 rounded-full bg-[#34c759]/45" />
          </div>
          <div className="flex items-center gap-[12%]">
            <CheckCircle2 className="h-[20%] w-[20%] text-[#007aff]" />
            <span className="h-[9%] flex-1 rounded-full bg-[#007aff]/45" />
          </div>
          <div className="flex items-center gap-[12%]">
            <CheckCircle2 className="h-[20%] w-[20%] text-[#ff9500]" />
            <span className="h-[9%] flex-1 rounded-full bg-[#d1d1d6]" />
          </div>
        </div>
      ),
    },
    {
      key: 'countdown',
      title: t.countdownWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #0a84ff 0%, #0055d4 100%)' }}
        >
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
    {
      key: 'shortcuts',
      title: t.shortcutsWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #5e5ce6 0%, #007aff 100%)' }}
        >
          <Zap className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'audio',
      title: t.audioWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #32ade6 0%, #007aff 100%)' }}
        >
          <CloudRain className="h-[48%] w-[48%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'calculator',
      title: t.calculatorWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #ff9f0a 0%, #ff6b00 100%)' }}
        >
          <Calculator className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'rss',
      title: t.rssWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #ff9500 0%, #ff3b30 100%)' }}
        >
          <Rss className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'tabs',
      title: t.tabsWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #0a84ff 0%, #5856d6 100%)' }}
        >
          <AppWindow className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'history',
      title: t.historyWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #6366f1 0%, #4f46e5 100%)' }}
        >
          <History className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'bookmarks-folder',
      title: t.bookmarksFolderWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #ff453a 0%, #d92d20 100%)' }}
        >
          <Bookmark className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'screen-time',
      title: t.screenTimeWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #34c759 0%, #16a34a 100%)' }}
        >
          <BarChart3 className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'downloads',
      title: t.downloadsWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #007aff 0%, #0055d4 100%)' }}
        >
          <Download className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'translate',
      title: t.translateWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #5e5ce6 0%, #007aff 100%)' }}
        >
          <Languages className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
    {
      key: 'stack',
      title: t.stackWidget,
      renderIcon: () => (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%] text-white"
          style={{ background: 'linear-gradient(145deg, #1c1c1e 0%, #3a3a3c 100%)' }}
        >
          <Layers className="h-[46%] w-[46%] stroke-[2.2]" />
        </div>
      ),
    },
  ];

  const renderLivePreview = renderWidgetLivePreview;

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
  const sizeBadge =
    currentVariant.w >= 2 && currentVariant.h >= 2
      ? t.widgetResizeLarge
      : currentVariant.w >= 2
      ? t.widgetResizeMedium
      : t.widgetResizeSmall;

  return (
    <div
      className="flex flex-1 flex-col items-center justify-between px-8 py-7"
      style={{ fontFamily: MAC_ROUNDED_FONT }}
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
        <div className="flex flex-col items-center">
          <h3 className="text-lg font-semibold text-[#1d1d1f]">{currentTitle}</h3>
          <span className="mt-0.5 rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-[#6e6e73]">
            {sizeBadge}
          </span>
        </div>
      </div>

      <div className="relative flex w-full flex-1 items-center justify-center">
        {activeVariants.length > 1 && (
          <button
            type="button"
            onClick={() =>
              onChangeSlide((i) => (i - 1 + activeVariants.length) % activeVariants.length)
            }
            className="absolute left-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#007aff] shadow cursor-pointer"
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
          <Suspense fallback={null}>{renderLivePreview(currentVariant)}</Suspense>
        </div>

        {activeVariants.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeSlide((i) => (i + 1) % activeVariants.length)}
            className="absolute right-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#007aff] shadow cursor-pointer"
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
                  idx === slideIdx ? 'bg-[#007aff] scale-125' : 'bg-slate-300'
                }`}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => onAddWidget(currentVariant, currentTitle)}
          className="rounded-xl bg-[#007aff] hover:bg-[#0066d6] px-8 py-2.5 text-sm font-medium text-white transition cursor-pointer"
        >
          {t.addWidget}
        </button>
      </div>
    </div>
  );
};
