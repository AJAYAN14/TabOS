import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import type { ClockData, WorldClockSlot } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT, type SupportedLang } from '../../i18n';
import { APPLE_SQUIRCLE_SMOOTHING, useSquircle } from '../../hooks/useSquircle';
import { Modal } from '../ui/Modal';
import { WORLD_LAND_PATH } from '../../data/worldMapLand';
import {
  estimateSunriseSunset,
  findWorldClockCity,
  formatTimeZoneOffsetText,
  getSolarDeclinationRad,
  getZonedClockParts,
  isNightBySun,
  WORLD_CLOCK_CITIES,
  type WorldClockCity,
} from '../../engine/worldClock';
import { MacClassicDial } from '../widgets/ClockWidget';

interface ClockWidgetModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimizeWindow?: (
    dialogEl: HTMLDivElement | null,
    onBeforeMinimize?: () => void
  ) => void;
  dialogElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  backdropElementRef?: React.MutableRefObject<HTMLDivElement | null>;
  hiddenForGenie?: boolean;
  skipEnterAnimation?: boolean;
  data: ClockData;
  onUpdate: (patch: Partial<ClockData>) => void;
  onClose: () => void;
}

function projectLonLat(lon: number, lat: number): { x: number; y: number } {
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const x = ((lon + 180) / 360) * 1000;
  const y = ((90 - clampedLat) / 180) * 500;
  return { x, y };
}

/**
 * 基于 UTC 时间与太阳赤纬同时生成晨昏线弧线与白天半球裁剪路径
 */
function buildTerminatorGeometry(date: Date): { curvePath: string; dayClipPath: string } {
  const declRad = getSolarDeclinationRad(date);
  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const sunLon = (12 - utcHours) * 15;
  const tanDecl = Math.tan(declRad);

  const curvePts: string[] = [];
  for (let lon = -180; lon <= 180; lon += 2) {
    const haRad = ((lon - sunLon) * Math.PI) / 180;
    const latRad =
      Math.abs(tanDecl) < 1e-4 ? 0 : Math.atan(-Math.cos(haRad) / tanDecl);
    const latDeg = Math.max(-85, Math.min(85, (latRad * 180) / Math.PI));
    const { x, y } = projectLonLat(lon, latDeg);
    curvePts.push(`${curvePts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }

  const curvePath = curvePts.join(' ');
  const closeY = declRad >= 0 ? 0 : 500;
  const dayClipPath = `${curvePath} L1000,${closeY} L0,${closeY} Z`;
  return { curvePath, dayClipPath };
}

interface WorldClockCityCardProps {
  slot: WorldClockSlot;
  matched?: WorldClockCity;
  now: Date;
  timeFormat: 12 | 24;
  lang: SupportedLang;
  labels: {
    today: string;
    tomorrow: string;
    yesterday: string;
    offsetSame: string;
    offsetHours: string;
    offsetMinutes: string;
    sunrisePrefix: string;
    sunsetPrefix: string;
    deleteItem: string;
  };
  onRemove: (cityId: string) => void;
}

const WorldClockCityCard: React.FC<WorldClockCityCardProps> = ({
  slot,
  matched,
  now,
  timeFormat,
  lang,
  labels,
  onRemove,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  useSquircle(cardRef, { radius: 14, smoothing: APPLE_SQUIRCLE_SMOOTHING });

  const parts = getZonedClockParts(now, slot.timeZone);
  const name = matched
    ? lang === 'zh-CN'
      ? matched.zhName
      : matched.enName
    : slot.cityLabel;
  const hh = String(timeFormat === 12 ? parts.hour24 % 12 || 12 : parts.hour24).padStart(
    2,
    '0'
  );
  const mm = String(parts.minute).padStart(2, '0');
  const offsetText = formatTimeZoneOffsetText(parts, {
    today: labels.today,
    tomorrow: labels.tomorrow,
    yesterday: labels.yesterday,
    offsetSame: labels.offsetSame,
    offsetHours: labels.offsetHours,
    offsetMinutes: labels.offsetMinutes,
  });
  const sun = matched
    ? estimateSunriseSunset(matched.lat, matched.lon, now, slot.timeZone)
    : null;
  const nowMin = parts.hour24 * 60 + parts.minute;
  const isNight = isNightBySun(nowMin, sun, parts.isNight);

  return (
    <div
      ref={cardRef}
      className="group relative flex flex-col items-center bg-[#2b2b2e] px-3 pt-3.5 pb-3 text-center transition-colors hover:bg-[#323236]"
    >
      <button
        type="button"
        onClick={() => onRemove(slot.cityId)}
        className="absolute right-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-white/[0.10] text-white/75 opacity-0 transition hover:bg-white/[0.22] hover:text-white group-hover:opacity-100 cursor-pointer"
        title={labels.deleteItem}
      >
        <X className="h-3 w-3" />
      </button>
      <div className="h-[88px] w-[88px]">
        <MacClassicDial
          dark={isNight}
          timeZone={slot.timeZone}
          bgColor={isNight ? '#000000' : '#f2f2f7'}
          compact
        />
      </div>
      <div className="mt-2.5 text-[12.5px] font-semibold leading-tight text-white/95 tabular-nums">
        {name} {hh}:{mm}
      </div>
      <div className="mt-1 text-[11px] leading-tight text-white/62">{offsetText}</div>
      {sun && (
        <div className="mt-1 space-y-0.5 text-[10.5px] leading-tight text-white/44 tabular-nums">
          <div>
            {labels.sunrisePrefix}
            {sun.sunrise}
          </div>
          <div>
            {labels.sunsetPrefix}
            {sun.sunset}
          </div>
        </div>
      )}
    </div>
  );
};

export const ClockWidgetModal: React.FC<ClockWidgetModalProps> = ({
  open,
  minimized = false,
  onMinimizeWindow,
  dialogElementRef,
  backdropElementRef,
  hiddenForGenie = false,
  skipEnterAnimation = false,
  data: _data,
  onClose,
}) => {
  const t = useT();
  const timeFormat = useAppStore((s) => s.settings.timeFormat);
  const lang = useAppStore((s) => s.settings.lang);
  const worldCities = useAppStore((s) => s.worldClockCities);
  const setWorldClockCities = useAppStore((s) => s.setWorldClockCities);
  const clipUid = useId().replace(/:/g, '');
  const dayClipId = `clock-day-clip-${clipUid}`;

  const [now, setNow] = useState(() => new Date());
  const [showAddCity, setShowAddCity] = useState(false);
  const [cityQuery, setCityQuery] = useState('');

  useEffect(() => {
    if (!open) {
      setShowAddCity(false);
      setCityQuery('');
      return;
    }
    setNow(new Date());
    const id = setInterval(() => {
      if (!document.hidden) setNow(new Date());
    }, 1000);
    return () => clearInterval(id);
  }, [open]);

  const persistWorldCities = (next: WorldClockSlot[]) => {
    setWorldClockCities(next);
  };

  const filteredCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    if (!q) return WORLD_CLOCK_CITIES;
    return WORLD_CLOCK_CITIES.filter(
      (c) =>
        c.zhName.toLowerCase().includes(q) ||
        c.enName.toLowerCase().includes(q) ||
        c.zhRegion.toLowerCase().includes(q) ||
        c.enRegion.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.timeZone.toLowerCase().includes(q)
    );
  }, [cityQuery]);

  if (!open && !minimized) return null;

  const { curvePath, dayClipPath } = buildTerminatorGeometry(now);

  const handleAddCity = (city: WorldClockCity) => {
    if (worldCities.some((s) => s.cityId === city.id)) {
      setShowAddCity(false);
      setCityQuery('');
      return;
    }
    const next: WorldClockSlot[] = [
      ...worldCities,
      {
        cityId: city.id,
        timeZone: city.timeZone,
        cityLabel: lang === 'zh-CN' ? city.zhName : city.enName,
      },
    ];
    persistWorldCities(next);
    setShowAddCity(false);
    setCityQuery('');
  };

  const handleRemoveCity = (cityId: string) => {
    persistWorldCities(worldCities.filter((s) => s.cityId !== cityId));
  };

  return (
    <Modal
      open={open}
      minimized={minimized}
      onClose={onClose}
      onMinimizeWindow={onMinimizeWindow}
      dialogElementRef={dialogElementRef}
      backdropElementRef={backdropElementRef}
      hiddenForGenie={hiddenForGenie}
      skipEnterAnimation={skipEnterAnimation}
      animateOpacity
      appearance="dark"
      allowFullscreen
      useAppWindowSize
      bodyClassName="p-0 overflow-hidden flex flex-col"
      surfaceClassName="bg-[#1c1c1e] text-white/95 border border-white/[0.11]"
      headerClassName="bg-[#1c1c1e] border-b border-transparent px-4 py-2.5"
      title={t.clockTabWorld}
      headerRight={
        <button
          type="button"
          onClick={() => {
            setShowAddCity((v) => !v);
            setCityQuery('');
          }}
          title={t.clockAddCity}
          className="flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.11] bg-white/[0.06] text-white/82 transition hover:bg-white/[0.14] hover:text-white active:scale-[0.95] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
      }
    >
      <div className="relative flex min-h-0 flex-1 flex-col bg-[#1c1c1e] text-white">
        <div className="relative w-full shrink-0 max-h-[58%] aspect-[2/1] overflow-hidden bg-black">
          <svg
            viewBox="0 0 1000 500"
            preserveAspectRatio="xMidYMid meet"
            className="block h-full w-full"
          >
            <defs>
              <clipPath id={dayClipId}>
                <path d={dayClipPath} />
              </clipPath>
            </defs>

            {Array.from({ length: 11 }, (_, i) => (
              <line
                key={`mer-${i}`}
                x1={(i + 1) * (1000 / 12)}
                y1="0"
                x2={(i + 1) * (1000 / 12)}
                y2="500"
                stroke="rgba(255,255,255,0.055)"
                strokeWidth="0.9"
              />
            ))}

            <path d={WORLD_LAND_PATH} fill="#232325" />

            <g clipPath={`url(#${dayClipId})`}>
              <path d={WORLD_LAND_PATH} fill="#464649" />
            </g>

            <path
              d={curvePath}
              fill="none"
              stroke="rgba(255,255,255,0.40)"
              strokeWidth="1.2"
            />

            {worldCities.map((slot) => {
              const matched = findWorldClockCity(slot);
              if (!matched) return null;
              const { x, y } = projectLonLat(matched.lon, matched.lat);
              const parts = getZonedClockParts(now, slot.timeZone);
              const hh = String(
                timeFormat === 12 ? parts.hour24 % 12 || 12 : parts.hour24
              ).padStart(2, '0');
              const mm = String(parts.minute).padStart(2, '0');
              const label = lang === 'zh-CN' ? matched.zhName : matched.enName;
              const alignEnd = x > 820;
              return (
                <g key={slot.cityId}>
                  <circle cx={x} cy={y} r="3.2" fill="#ff9f0a" />
                  <text
                    x={alignEnd ? x - 7 : x + 7}
                    y={y + 1}
                    fill="#f2f2f7"
                    stroke="#000000"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                    style={{ paintOrder: 'stroke' }}
                    fontSize="11.5"
                    fontWeight="600"
                    textAnchor={alignEnd ? 'end' : 'start'}
                  >
                    {label}
                  </text>
                  <text
                    x={alignEnd ? x - 7 : x + 7}
                    y={y + 13}
                    fill="rgba(255,255,255,0.72)"
                    stroke="#000000"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                    style={{ paintOrder: 'stroke' }}
                    fontSize="10"
                    textAnchor={alignEnd ? 'end' : 'start'}
                  >
                    {hh}:{mm}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(150px,168px))] content-start justify-start gap-3 overflow-y-auto overscroll-contain bg-[#1c1c1e] p-4">
          {worldCities.map((slot) => (
            <WorldClockCityCard
              key={slot.cityId}
              slot={slot}
              matched={findWorldClockCity(slot)}
              now={now}
              timeFormat={timeFormat}
              lang={lang}
              labels={{
                today: t.clockToday,
                tomorrow: t.clockTomorrow,
                yesterday: t.clockYesterday,
                offsetSame: t.clockOffsetSame,
                offsetHours: t.clockOffsetHours,
                offsetMinutes: t.clockOffsetMinutes,
                sunrisePrefix: t.clockSunrisePrefix,
                sunsetPrefix: t.clockSunsetPrefix,
                deleteItem: t.clockDeleteItem,
              }}
              onRemove={handleRemoveCity}
            />
          ))}
        </div>

        {showAddCity && (
          <div className="absolute right-3 top-2 z-20 w-[280px] rounded-[14px] border border-white/12 bg-[#2c2c2e]/96 p-2.5 text-white shadow-2xl">
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
              <input
                type="text"
                autoFocus
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder={t.clockSearchCityPlaceholder}
                className="w-full rounded-[8px] border border-white/10 bg-white/[0.06] py-1.5 pl-8 pr-2.5 text-[12px] text-white outline-none placeholder:text-white/35 focus:border-white/25"
              />
            </div>
            <div className="max-h-[220px] divide-y divide-white/[0.06] overflow-y-auto">
              {filteredCities.map((city) => {
                const exists = worldCities.some((s) => s.cityId === city.id);
                const name = lang === 'zh-CN' ? city.zhName : city.enName;
                const region = lang === 'zh-CN' ? city.zhRegion : city.enRegion;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => handleAddCity(city)}
                    className="flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[12px] hover:bg-white/[0.08] cursor-pointer"
                  >
                    <span className="truncate">
                      <span className="font-medium">{name}</span>
                      <span className="ml-1.5 text-white/50">{region}</span>
                    </span>
                    {exists && <Check className="h-3.5 w-3.5 text-[#ff9f0a]" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
