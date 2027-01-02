import React from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useT } from '../../../i18n';
import { getIntlLocale, isZhLang, type SupportedLang } from '../../../i18n/types';
import type { LocaleMessages } from '../../../i18n/types';
import { useAppStore } from '../../../store/useAppStore';
import { buildSmartRecommendedStack } from '../../../engine/smartStackRecommender';
import { ClockWidget } from '../../widgets/ClockWidget';
import { SearchWidget } from '../../widgets/SearchWidget';
import { TodoWidget } from '../../widgets/TodoWidget';
import { NotepadWidget } from '../../widgets/NotepadWidget';
import { HabitsWidget } from '../../widgets/HabitsWidget';
import { CountdownWidget } from '../../widgets/CountdownWidget';
import { WeatherIcon, WeatherWidget } from '../../widgets/WeatherWidget';
import { CalendarWidget } from '../../widgets/CalendarWidget';
import { TranslateWidget } from '../../widgets/TranslateWidget';
import { MailWidget } from '../../widgets/MailWidget';
import { AiAssistantWidget } from '../../widgets/AiAssistantWidget';
import { CalculatorWidget } from '../../widgets/CalculatorWidget';
import { RssWidget } from '../../widgets/RssWidget';
import { HistoryWidget } from '../../widgets/HistoryWidget';
import { BookmarkFolderWidget } from '../../widgets/BookmarkFolderWidget';
import { ScreenTimeWidget } from '../../widgets/ScreenTimeWidget';
import { SystemMonitorWidget } from '../../widgets/SystemMonitorWidget';
import { DownloadsWidget } from '../../widgets/DownloadsWidget';
import { FinanceWidget } from '../../widgets/FinanceWidget';
import { AiQuotaWidget } from '../../widgets/AiQuotaWidget';
import { WidgetStack } from '../../widgets/WidgetStack';
import { toLogicalWidgetSpan } from '../../../engine/grid';
import { MAC_ROUNDED_FONT } from '../../widgets/widgetTheme';
import {
  getAppleMonthLabel,
  getAppleShortWeekday,
  getLunarDateInfo,
} from '../../../engine/calendar';
import {
  WIDGET_VARIANTS,
  resolveWidgetVariantForLang,
  type WidgetKey,
  type WidgetSlideVariant,
} from './constants';

interface WidgetCatalogPaneProps {
  lang: SupportedLang;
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
  const { widthCells: lw, heightCells: lh } = toLogicalWidgetSpan(variant.w, variant.h);
  switch (variant.data.type) {
    case 'clock':
      return (
        <ClockWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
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
          widthCells={lw}
          heightCells={lh}
          preview
          onOpenModal={noop}
        />
      );
    case 'todo':
      return (
        <TodoWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onOpenModal={noop}
        />
      );
    case 'habits':
      return (
        <HabitsWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onOpenModal={noop}
        />
      );
    case 'countdown':
      return (
        <CountdownWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onUpdate={noop}
          onOpenModal={noop}
        />
      );
    case 'weather':
      return (
        <WeatherWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onUpdate={noop}
          onOpenModal={noop}
        />
      );
    case 'calendar':
      return (
        <CalendarWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onOpenModal={noop}
        />
      );
    case 'calculator':
      return (
        <CalculatorWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onOpenModal={noop}
        />
      );
    case 'finance':
      return (
        <FinanceWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onUpdate={noop}
          onOpenModal={noop}
        />
      );
    case 'ai-quota':
      return (
        <AiQuotaWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onUpdate={noop}
          onOpenModal={noop}
        />
      );
    case 'rss':
      return (
        <RssWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onOpenModal={noop}
        />
      );
    case 'history':
      return (
        <HistoryWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
        />
      );
    case 'bookmarks-folder':
      return (
        <BookmarkFolderWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
          onOpenModal={noop}
        />
      );
    case 'screen-time':
      return (
        <ScreenTimeWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
        />
      );
    case 'system-monitor':
      return (
        <SystemMonitorWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
        />
      );
    case 'downloads':
      return (
        <DownloadsWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
        />
      );
    case 'translate':
      return (
        <TranslateWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
        />
      );
    case 'mail':
      return (
        <MailWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
        />
      );
    case 'ai':
      return (
        <AiAssistantWidget
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
          preview
        />
      );
    case 'stack':
      return (
        <WidgetStack
          data={variant.data}
          widthCells={lw}
          heightCells={lh}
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

export function resolveWidgetVariantStyleLabel(
  variant: WidgetSlideVariant,
  t: LocaleMessages
): string | null {
  const { data } = variant;
  switch (data.type) {
    case 'calendar': {
      const vt = data.viewType;
      if (vt === 'month') return t.calendarWidgetModeMonth;
      if (vt === 'schedule') return t.calendarWidgetModeSchedule;
      if (vt === 'timeline') return t.calendarModeTimeline;
      if (vt === 'list') return t.calendarModeList;
      return variant.w <= 2 && variant.h <= 2
        ? t.calendarWidgetModeDate
        : t.calendarWidgetModeMonth;
    }
    case 'clock': {
      switch (data.viewType) {
        case 'digital':
        case 'digital-1':
        case 'digital-ticks':
        case 'flip':
          return t.clockStyleDigital;
        case 'clock-1':
        case 'analog':
          return t.clockStyleClock1;
        case 'clock-2':
        case 'analog-1':
          return t.clockStyleClock2;
        case 'clock-3':
        case 'analog-2':
          return t.clockStyleClock3;
        case 'city-digital':
          return t.clockStyleCityDigital;
        case 'city-1':
          return t.clockStyleCity1;
        case 'city-2':
          return t.clockStyleCity2;
        case 'city-3':
          return t.clockStyleCity3;
        case 'world-clock':
          return t.clockStyleWorld;
        default:
          return t.clockStyleClock1;
      }
    }
    case 'weather': {
      if (data.viewMode === 'sunset') return t.weatherViewSunset;
      if (data.viewMode === 'precip') return t.weatherViewPrecip;
      if (data.detailSlot === 'metrics') return t.weatherSlotMetrics;
      if (data.detailSlot === 'hourly') return t.weatherSlotHourly;
      if (data.detailSlot === 'daily') return t.weatherSlotDaily;
      if (data.detailSlot === 'sun') return t.weatherSlotSun;
      return t.weatherViewForecast;
    }
    case 'notepad':
      return data.viewType === 'closed' ? t.notepadDisplaySingle : t.notepadDisplayList;
    case 'countdown':
      if (data.mode === 'timer') return t.countdownModeTimer;
      return t.countdownModeDate;
    case 'calculator':
      if (data.mode === 'currency') return t.variantCalcCurrency;
      return t.variantCalcStandard;
    case 'history':
      return data.sortBy === 'frequent' ? t.variantHistoryFrequent : t.variantHistoryRecent;
    case 'finance':
      return data.viewMode === 'monthly' ? t.financeViewMonthly : t.financeViewAnnual;
    default:
      return null;
  }
}

export const WidgetAppIcon: React.FC<{
  widgetKey: WidgetKey;
  lang?: SupportedLang;
  compact?: boolean;
}> = ({ widgetKey, lang = 'zh-CN', compact = false }) => {
  const now = new Date();
  const catalogDay = now.getDate();
  const catalogWeekday = getAppleShortWeekday(now, lang);
  const catalogMonth = isZhLang(lang)
    ? getAppleMonthLabel(now, lang)
    : now.toLocaleDateString(getIntlLocale(lang), { month: 'short' }).toUpperCase();
  const catalogLunarChars = Array.from(
    `${getLunarDateInfo(now).monthLabel}${getLunarDateInfo(now).dayLabel}`
  );

  switch (widgetKey) {
    case 'calendar':
      if (compact) {
        return (
          <div
            className="flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-[24%] bg-white text-[#1c1c1e] ring-1 ring-inset ring-black/10"
            style={{ fontFamily: MAC_ROUNDED_FONT }}
          >
            <div className="h-[28%] w-full bg-[#ff3b30]" />
            <span className="flex-1 flex items-center justify-center text-[9.5px] font-bold leading-none tabular-nums">
              {catalogDay}
            </span>
          </div>
        );
      }
      return (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-[3px] rounded-[24%] bg-white pb-[2px] text-[#000000]"
          style={{ fontFamily: MAC_ROUNDED_FONT }}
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
      );
    case 'clock':
      return (
        <div className="flex h-full w-full items-center justify-center rounded-[24%] bg-[#1c1c1e] p-[13%]">
          <div className="relative flex h-full w-full items-center justify-center rounded-full bg-white">
            <span
              className={`absolute top-[18%] h-[30%] ${
                compact ? 'w-[1.2px]' : 'w-[2.5px]'
              } rounded-full bg-[#1c1c1e] origin-bottom`}
            />
            <span
              className={`absolute top-[26%] left-1/2 h-[24%] ${
                compact ? 'w-[1px]' : 'w-[2px]'
              } rounded-full bg-[#ff9500] origin-bottom rotate-[55deg]`}
            />
            <span className="h-[12%] w-[12%] rounded-full bg-[#ff3b30]" />
          </div>
        </div>
      );
    case 'search':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#e0f2fe" />
          <circle cx="14.5" cy="14.5" r="7.5" fill="#0284c7" />
          <circle cx="14.5" cy="14.5" r="4.5" fill="#7dd3fc" />
          <path d="M20 20l5 5" stroke="#0369a1" strokeWidth="3.4" strokeLinecap="round" />
        </svg>
      );
    case 'notepad':
      return (
        <div className="flex h-full w-full flex-col overflow-hidden rounded-[24%] bg-white ring-1 ring-inset ring-black/8">
          <div
            className="h-[30%] w-full shrink-0"
            style={{ background: 'linear-gradient(180deg, #ffd60a 0%, #ff9f0a 100%)' }}
          />
          <div className="flex flex-1 flex-col justify-center gap-[15%] px-[18%]">
            <span className="h-[10%] w-full rounded-full bg-[#d1d1d6]" />
            <span className="h-[10%] w-[78%] rounded-full bg-[#d1d1d6]" />
          </div>
        </div>
      );
    case 'todo':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#f8fafc" />
          <rect x="0.5" y="0.5" width="31" height="31" rx="7" fill="none" stroke="#000000" strokeOpacity="0.08" />
          <circle cx="8.5" cy="9.5" r="2.4" fill="#007aff" />
          <rect x="13" y="8" width="13" height="3" rx="1.5" fill="#cbd5e1" />
          <circle cx="8.5" cy="16" r="2.4" fill="#ff3b30" />
          <rect x="13" y="14.5" width="11" height="3" rx="1.5" fill="#cbd5e1" />
          <circle cx="8.5" cy="22.5" r="2.4" fill="#ff9500" />
          <rect x="13" y="21" width="9" height="3" rx="1.5" fill="#cbd5e1" />
        </svg>
      );
    case 'habits':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#f2f2f7" />
          <rect x="0.5" y="0.5" width="31" height="31" rx="7" fill="none" stroke="#000000" strokeOpacity="0.08" />
          <circle cx="9.2" cy="11.5" r="3.4" fill="#34c759" />
          <path d="M7.6 11.5l1.1 1.1 2.2-2.2" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="14.5" y="10" width="11.5" height="3" rx="1.5" fill="#34c759" fillOpacity="0.55" />
          <circle cx="9.2" cy="20.5" r="3.4" fill="#007aff" />
          <path d="M7.6 20.5l1.1 1.1 2.2-2.2" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="14.5" y="19" width="10" height="3" rx="1.5" fill="#007aff" fillOpacity="0.55" />
        </svg>
      );
    case 'countdown':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#dbeafe" />
          <rect x="12.5" y="4.5" width="7" height="3" rx="1.5" fill="#1d4ed8" />
          <circle cx="16" cy="17.5" r="9.5" fill="#2563eb" />
          <circle cx="16" cy="17.5" r="6.4" fill="#93c5fd" />
          <path d="M16 17.5V12.5l3.6 2.8A4.6 4.6 0 0 1 16 22.1Z" fill="#1d4ed8" />
        </svg>
      );
    case 'weather':
      return (
        <div
          className="flex h-full w-full items-center justify-center rounded-[24%]"
          style={{
            background: 'linear-gradient(180deg, #1b6bc2 0%, #3088d8 48%, #5aa9eb 100%)',
          }}
        >
          <WeatherIcon kind="partly-cloudy" className="h-[68%] w-[68%]" />
        </div>
      );
    case 'calculator':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#ffedd5" />
          <rect x="6.5" y="5.5" width="19" height="21" rx="4" fill="#ea580c" />
          <rect x="9.5" y="8.5" width="13" height="5" rx="1.6" fill="#fed7aa" />
          <circle cx="11.5" cy="17.5" r="1.8" fill="#fdba74" />
          <circle cx="16" cy="17.5" r="1.8" fill="#fdba74" />
          <circle cx="20.5" cy="17.5" r="1.8" fill="#fff7ed" />
          <circle cx="11.5" cy="22.3" r="1.8" fill="#fdba74" />
          <circle cx="16" cy="22.3" r="1.8" fill="#fdba74" />
          <circle cx="20.5" cy="22.3" r="1.8" fill="#fff7ed" />
        </svg>
      );
    case 'rss':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#fef3c7" />
          <path d="M8 9a15 15 0 0 1 15 15h-4a11 11 0 0 0-11-11V9z" fill="#f59e0b" />
          <path d="M8 15a9 9 0 0 1 9 9h-4a5 5 0 0 0-5-5v-4z" fill="#ea580c" />
          <circle cx="10.5" cy="21.5" r="2.8" fill="#c2410c" />
        </svg>
      );
    case 'history':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#ede9fe" />
          <circle cx="16" cy="16" r="9.5" fill="#7c3aed" />
          <circle cx="16" cy="16" r="6.2" fill="#c4b5fd" />
          <path d="M16 12v4.3l3 1.8" fill="none" stroke="#4c1d95" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'bookmarks-folder':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#ffe4e6" />
          <path d="M11 7.5h11.5a2 2 0 0 1 2 2V24l-5.75-3.4L13 24V9.5z" fill="#fb7185" />
          <path d="M8.5 9.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2V25l-6.5-3.8L8.5 25z" fill="#e11d48" />
        </svg>
      );
    case 'screen-time':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#dcfce7" />
          <rect x="6.5" y="15" width="5.2" height="10.5" rx="2.2" fill="#86efac" />
          <rect x="13.4" y="7" width="5.2" height="18.5" rx="2.2" fill="#16a34a" />
          <rect x="20.3" y="11.5" width="5.2" height="14" rx="2.2" fill="#22c55e" />
        </svg>
      );
    case 'system-monitor':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#cffafe" />
          <rect x="7" y="7" width="18" height="18" rx="4.5" fill="#0891b2" />
          <rect x="11.5" y="11.5" width="9" height="9" rx="2" fill="#67e8f9" />
          <circle cx="16" cy="16" r="2.2" fill="#155e75" />
        </svg>
      );
    case 'downloads':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#dbeafe" />
          <rect x="6" y="18.5" width="20" height="7" rx="3" fill="#60a5fa" />
          <path d="M13 6.5h6v8h3.6L16 21.5 9.4 14.5H13z" fill="#1d4ed8" />
        </svg>
      );
    case 'translate':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#e0edff" />
          <rect x="6" y="6" width="14" height="14" rx="4" fill="#60a5fa" />
          <rect x="12" y="12" width="14" height="14" rx="4" fill="#1d4ed8" />
          <text
            x="19"
            y="22.2"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="700"
            fill="#ffffff"
            fontFamily="system-ui"
          >
            文
          </text>
        </svg>
      );
    case 'mail':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#fff0eb" />
          <rect x="5" y="9" width="22" height="15" rx="3.2" fill="#fb923c" />
          <path d="M5.4 10.6L16 18l10.6-7.4A3 3 0 0 0 24 9H8a3 3 0 0 0-2.6 1.6Z" fill="#ea580c" />
          <circle cx="25" cy="9.5" r="3" fill="#ffffff" />
          <circle cx="25" cy="9.5" r="1.8" fill="#ea580c" />
        </svg>
      );
    case 'ai':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#f3e8ff" />
          <circle cx="14" cy="17" r="7.5" fill="#9333ea" />
          <circle cx="19.5" cy="13.5" r="6" fill="#38bdf8" fillOpacity="0.86" />
          <circle cx="16.5" cy="15.5" r="3.4" fill="#ffffff" fillOpacity="0.9" />
        </svg>
      );
    case 'ai-quota':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#dbeafe" />
          <path d="M8 21a8 8 0 1 1 16 0" fill="none" stroke="#93c5fd" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M8 21a8 8 0 0 1 11.8-7" fill="none" stroke="#007aff" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="16" y1="21" x2="20.8" y2="14.2" stroke="#1d4ed8" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="16" cy="21" r="2.2" fill="#1d4ed8" />
        </svg>
      );
    case 'finance':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#dcfce7" />
          <rect x="6" y="11" width="20" height="13" rx="3" fill="#16a34a" />
          <path d="M9 11V9.5A2.5 2.5 0 0 1 11.5 7h9A2.5 2.5 0 0 1 23 9.5V11" fill="none" stroke="#15803d" strokeWidth="2.2" />
          <rect x="10" y="15.5" width="7" height="2.2" rx="1.1" fill="#bbf7d0" />
          <circle cx="21.5" cy="17.5" r="2.2" fill="#ffffff" />
        </svg>
      );
    case 'stack':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full">
          <rect width="32" height="32" fill="#fef3c7" />
          <rect x="9" y="6.5" width="14" height="10" rx="3" fill="#fbbf24" />
          <rect x="6.5" y="11.5" width="19" height="10.5" rx="3" fill="#f59e0b" />
          <rect x="4.5" y="16.5" width="23" height="9.5" rx="3" fill="#b45309" />
        </svg>
      );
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
  const screens = useAppStore((s) => s.screens);
  const activeScreenId = useAppStore((s) => s.activeScreenId);
  const todos = useAppStore((s) => s.todos);
  const habits = useAppStore((s) => s.habits);
  const notes = useAppStore((s) => s.notes);
  const calendarEvents = useAppStore((s) => s.calendarEvents);
  const mailSettings = useAppStore((s) => s.settings.mail);

  const widgetCatalog: { key: WidgetKey; title: string }[] = [
    { key: 'stack', title: t.stackWidget },
    { key: 'calendar', title: t.calendarWidget },
    { key: 'clock', title: t.clockWidget },
    { key: 'search', title: t.searchWidget },
    { key: 'notepad', title: t.notepadWidget },
    { key: 'todo', title: t.todoWidget },
    { key: 'habits', title: t.habitsWidget },
    { key: 'countdown', title: t.countdownWidget },
    { key: 'weather', title: t.weatherWidget },
    { key: 'calculator', title: t.calculatorWidget },
    { key: 'rss', title: t.rssWidget },
    { key: 'history', title: t.historyWidget },
    { key: 'bookmarks-folder', title: t.bookmarksFolderWidget },
    { key: 'screen-time', title: t.screenTimeWidget },
    { key: 'system-monitor', title: t.systemMonitorWidget },
    { key: 'downloads', title: t.downloadsWidget },
    { key: 'translate', title: t.translateWidget },
    { key: 'mail', title: t.mailWidget },
    { key: 'ai', title: t.aiWidget },
    { key: 'ai-quota', title: t.aiQuotaWidget },
    { key: 'finance', title: t.financeWidget },
  ];

  const renderLivePreview = renderWidgetLivePreview;

  if (!openWidget) {
    return (
      <div className="flex-1 overflow-y-auto px-8 py-5">
        <div className="grid grid-cols-4 gap-6 sm:gap-7">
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
              <div className="flex h-[76px] w-[76px] items-center justify-center rounded-[24%] bg-white shadow-[0_6px_20px_rgba(15,23,42,0.08)] group-hover:scale-105 transition overflow-hidden">
                <WidgetAppIcon widgetKey={w.key} lang={lang} />
              </div>
              <span className="text-[13px] font-medium text-[#363636]">{w.title}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const activeVariants = WIDGET_VARIANTS[openWidget];
  const rawVariant = activeVariants[slideIdx] ?? activeVariants[0];
  if (!rawVariant) return null;
  const resolvedVariant = resolveWidgetVariantForLang(rawVariant, lang);
  const currentVariant =
    resolvedVariant.data.type === 'stack'
      ? {
          ...resolvedVariant,
          data: buildSmartRecommendedStack(
            resolvedVariant.w,
            resolvedVariant.h,
            {
              screens,
              activeScreenId,
              todos,
              habits,
              notes,
              calendarEvents,
              mailSettings,
            },
            resolvedVariant.data.items
          ),
        }
      : resolvedVariant;

  const currentTitle = widgetCatalog.find((w) => w.key === openWidget)?.title || t.widgets;
  const { widthCells: badgeW, heightCells: badgeH } = toLogicalWidgetSpan(
    currentVariant.w,
    currentVariant.h
  );
  const sizeBadge =
    badgeW >= 2 && badgeH >= 2
      ? t.widgetResizeLarge
      : badgeW >= 2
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
          <h3 className="text-lg font-semibold text-[#1c1c1e]">{currentTitle}</h3>
          <span className="mt-0.5 rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-[#6c6c70]">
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
          {renderLivePreview(currentVariant)}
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
          className="rounded-xl bg-[#007aff] hover:bg-[#007aff] px-8 py-2.5 text-sm font-medium text-white transition cursor-pointer"
        >
          {t.addWidget}
        </button>
      </div>
    </div>
  );
};
