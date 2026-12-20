import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Droplets,
  Eye,
  Navigation,
  RefreshCw,
  Search,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
} from 'lucide-react';
import type { WeatherDetailSlot, WeatherWidgetData } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useT } from '../../i18n';
import {
  fetchWeatherSnapshot,
  getAppleTempBarStyle,
  getWeatherIconKind,
  getWeatherTheme,
  searchWeatherCities,
  type WeatherCityOption,
} from '../../platform/weather';
import { Modal, MacSegmentedControl, macFieldClass } from '../ui/Modal';
import { useSystemDark } from '../../hooks/useSystemDark';
import {
  AppleLocationArrow,
  formatDailyLabel,
  formatHourlyLabel,
  WeatherBackdropEffects,
  WeatherIcon,
} from '../widgets/WeatherWidget';

interface WeatherModalProps {
  open: boolean;
  data: WeatherWidgetData | null;
  onUpdate: (patch: Partial<WeatherWidgetData>) => void;
  onClose: () => void;
}

export const WeatherModal: React.FC<WeatherModalProps> = ({ open, data, onUpdate, onClose }) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const systemDark = useSystemDark();
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<WeatherCityOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [hostDraft, setHostDraft] = useState('');
  const [keyDraft, setKeyDraft] = useState('');

  useEffect(() => {
    if (!open || !data) return;
    setCityQuery('');
    setCityResults([]);
    setSearchError(null);
    setErrorMsg(null);
    setHostDraft(data.apiHost ?? '');
    setKeyDraft(data.apiKey ?? '');
  }, [open, data?.apiHost, data?.apiKey]);

  const snapshot = data?.cached ?? null;
  const theme = getWeatherTheme(snapshot?.icon, snapshot?.sunrise, snapshot?.sunset);

  const hourlyList = useMemo(() => (snapshot?.hourly ?? []).slice(0, 12), [snapshot?.hourly]);
  const dailyList = useMemo(() => (snapshot?.daily ?? []).slice(0, 7), [snapshot?.daily]);

  const weekBounds = useMemo(() => {
    if (dailyList.length === 0) return { min: 0, max: 30 };
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const d of dailyList) {
      const dMin = Number(d.tempMin);
      const dMax = Number(d.tempMax);
      if (Number.isFinite(dMin) && dMin < min) min = dMin;
      if (Number.isFinite(dMax) && dMax > max) max = dMax;
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 30 };
    return { min, max };
  }, [dailyList]);

  if (!open || !data) return null;

  const runRefresh = async (nextConfig?: Partial<WeatherWidgetData>, explicitCoord?: string) => {
    const merged = { ...data, ...nextConfig };
    const syncConfig: Partial<WeatherWidgetData> = {
      locationMode: merged.locationMode,
      customLocationId: merged.customLocationId,
      customLocationName: merged.customLocationName,
      apiHost: merged.apiHost,
      apiKey: merged.apiKey,
    };
    const locationChanged =
      Boolean(nextConfig) &&
      ('locationMode' in nextConfig! || 'customLocationId' in nextConfig!);
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const fresh = await fetchWeatherSnapshot({
        locationMode: merged.locationMode,
        customLocationId: merged.customLocationId,
        customLocationName: merged.customLocationName,
        apiHost: merged.apiHost,
        apiKey: merged.apiKey,
        coord: explicitCoord ?? (locationChanged ? undefined : data.cached?.coord),
      });
      onUpdate({ ...syncConfig, cached: fresh });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg === 'MISSING_CONFIG' ? t.weatherMissingConfig : t.weatherLoadFailed);
      if (nextConfig) onUpdate(syncConfig);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSearchCity = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = cityQuery.trim();
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    try {
      const list = await searchWeatherCities(q, {
        apiHost: data.apiHost,
        apiKey: data.apiKey,
      });
      setCityResults(list);
      if (list.length === 0) {
        setSearchError(t.weatherNoCityFound);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSearchError(msg === 'MISSING_CONFIG' ? t.weatherMissingConfig : t.weatherLoadFailed);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectCity = (city: WeatherCityOption) => {
    setCityResults([]);
    setCityQuery('');
    const lonNum = Number(city.lon);
    const latNum = Number(city.lat);
    const coord =
      Number.isFinite(lonNum) && Number.isFinite(latNum)
        ? `${lonNum.toFixed(2)},${latNum.toFixed(2)}`
        : undefined;
    void runRefresh(
      {
        locationMode: 'custom',
        customLocationId: city.id,
        customLocationName: city.name,
      },
      coord
    );
  };

  const handleUseAutoLocation = () => {
    setCityResults([]);
    setCityQuery('');
    void runRefresh({
      locationMode: 'auto',
      customLocationId: undefined,
      customLocationName: undefined,
    });
  };

  const handleSaveApiConfig = (e: React.FormEvent) => {
    e.preventDefault();
    void runRefresh({
      apiHost: hostDraft.trim() || undefined,
      apiKey: keyDraft.trim() || undefined,
    });
  };

  const isAuto = data.locationMode === 'auto' && !snapshot?.isFallbackLocation;
  const currentNum = snapshot ? Number(snapshot.temp) : NaN;

  return (
    <Modal
      open={open}
      onClose={onClose}
      allowFullscreen={false}
      maxWidthClass="max-w-[540px]"
      bodyClassName="p-0"
      headerCenter={
        <div className="flex items-center gap-1.5 min-w-0">
          {isAuto && <AppleLocationArrow className="h-3 w-3 shrink-0 text-[#007aff]" />}
          <h2
            className={`truncate text-[13.5px] font-semibold ${
              systemDark ? 'text-white/92' : 'text-[#1d1d1f]'
            }`}
          >
            {snapshot?.location || t.weatherLocal}
          </h2>
        </div>
      }
      headerRight={
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void runRefresh()}
          aria-label={t.weatherRefresh}
          className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer disabled:opacity-50 ${
            systemDark
              ? 'text-white/65 hover:bg-white/10 hover:text-white'
              : 'text-[#6e6e73] hover:bg-black/[0.06] hover:text-[#1d1d1f]'
          }`}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      }
    >
      <div className="mx-auto flex w-full flex-col">
        {/* 苹果天气沉浸式主看板 */}
        <div className="px-5 pt-4 pb-4">
          <div
            className="relative overflow-hidden rounded-[22px] p-5 text-white shadow-[0_14px_34px_rgba(15,23,42,0.18)]"
            style={{ background: theme.gradient }}
          >
            <WeatherBackdropEffects
              glowColor={theme.glowColor}
              isNight={theme.isNight}
              kind={theme.kind}
            />

            {snapshot ? (
              <div className="relative z-10 space-y-4">
                {/* 居中 Hero 区块 */}
                <div className="flex flex-col items-center text-center pt-1 pb-1">
                  <div className="flex items-center gap-1.5 text-[15px] font-semibold tracking-tight">
                    <span>{snapshot.location}</span>
                    {isAuto && <AppleLocationArrow className="h-3 w-3 opacity-90" />}
                  </div>
                  <div className="mt-1 text-[58px] font-extralight leading-none tracking-[-0.04em] tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.14)]">
                    {snapshot.temp}°
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[14px] font-medium text-white/95">
                    <WeatherIcon kind={theme.kind} className="h-5 w-5" />
                    <span>{snapshot.text}</span>
                  </div>
                  <div className="mt-0.5 text-[13px] font-medium text-white/85 tabular-nums">
                    {t.weatherHighShort}
                    {snapshot.tempMax}° {'  '}
                    {t.weatherLowShort}
                    {snapshot.tempMin}°
                  </div>
                </div>

                {/* 逐小时预报 */}
                {hourlyList.length > 0 && (
                  <div className="rounded-2xl border border-white/14 bg-white/12 px-3.5 py-2.5 backdrop-blur-md">
                    <div className="mb-2 text-[10px] font-semibold tracking-wider text-white/70 uppercase">
                      {t.weatherHourlyTitle}
                    </div>
                    <div className="flex items-center gap-4 overflow-x-auto pb-1">
                      {hourlyList.map((hour, idx) => {
                        const isNow = idx === 0;
                        const hourKind = isNow ? theme.kind : getWeatherIconKind(hour.icon);
                        const hourTemp = isNow ? snapshot.temp : hour.temp;
                        const popVal = Number(hour.pop ?? 0);
                        return (
                          <div
                            key={hour.fxTime}
                            className="flex shrink-0 flex-col items-center gap-1.5 min-w-[40px]"
                          >
                            <span className="text-[11px] font-medium text-white/80 tabular-nums">
                              {isNow ? t.weatherNow : formatHourlyLabel(hour.fxTime, lang)}
                            </span>
                            <div className="flex flex-col items-center">
                              <WeatherIcon kind={hourKind} className="h-6 w-6" />
                              {popVal >= 30 && (
                                <span className="text-[9px] font-semibold text-[#8AD4FF] tabular-nums">
                                  {popVal}%
                                </span>
                              )}
                            </div>
                            <span className="pl-[0.22em] text-[13px] font-semibold tabular-nums">
                              {hourTemp}°
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 多日预报温度渐变条 */}
                {dailyList.length > 0 && (
                  <div className="rounded-2xl border border-white/14 bg-white/12 px-3.5 py-2.5 backdrop-blur-md">
                    <div className="mb-2 text-[10px] font-semibold tracking-wider text-white/70 uppercase">
                      {t.weatherDailyTitle}
                    </div>
                    <div className="space-y-2">
                      {dailyList.map((day, idx) => {
                        const dayMin = Number(day.tempMin);
                        const dayMax = Number(day.tempMax);
                        const bar = getAppleTempBarStyle(
                          dayMin,
                          dayMax,
                          weekBounds.min,
                          weekBounds.max,
                          idx === 0 && Number.isFinite(currentNum) ? currentNum : undefined
                        );
                        return (
                          <div
                            key={day.fxDate || idx}
                            className="grid grid-cols-[44px_26px_34px_1fr_34px] items-center gap-2 text-[13px]"
                          >
                            <span className="font-semibold text-white/95">
                              {formatDailyLabel(day.fxDate, idx, lang, t.weatherToday)}
                            </span>
                            <div className="flex justify-center">
                              <WeatherIcon
                                kind={getWeatherIconKind(day.iconDay, false)}
                                className="h-5 w-5"
                              />
                            </div>
                            <span className="text-right font-medium text-white/65 tabular-nums">
                              {day.tempMin}°
                            </span>
                            <div className="relative h-[5px] w-full rounded-full bg-black/22">
                              <div
                                className="absolute top-0 bottom-0 rounded-full"
                                style={{
                                  left: `${bar.leftPct}%`,
                                  width: `${bar.widthPct}%`,
                                  background: bar.gradient,
                                }}
                              />
                              {bar.dotPct !== null && (
                                <span
                                  className="absolute top-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.45)]"
                                  style={{ left: `${bar.dotPct}%` }}
                                />
                              )}
                            </div>
                            <span className="text-right font-semibold text-white tabular-nums">
                              {day.tempMax}°
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 气象细节指标小卡 */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-white/14 bg-white/12 px-3 py-2 backdrop-blur-md">
                    <div className="flex items-center gap-1 text-[10px] font-medium text-white/70">
                      <Thermometer className="h-3 w-3" />
                      <span>{t.weatherFeelsLike}</span>
                    </div>
                    <div className="mt-0.5 text-[16px] font-semibold tabular-nums">
                      {snapshot.feelsLike}°
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/14 bg-white/12 px-3 py-2 backdrop-blur-md">
                    <div className="flex items-center gap-1 text-[10px] font-medium text-white/70">
                      <Droplets className="h-3 w-3" />
                      <span>{t.weatherHumidity}</span>
                    </div>
                    <div className="mt-0.5 text-[16px] font-semibold tabular-nums">
                      {snapshot.humidity}%
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/14 bg-white/12 px-3 py-2 backdrop-blur-md">
                    <div className="flex items-center gap-1 text-[10px] font-medium text-white/70">
                      <Compass className="h-3 w-3" />
                      <span>{t.weatherWind}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[14px] font-semibold">
                      {snapshot.windDir ? `${snapshot.windDir} ${snapshot.windScale ?? ''}` : '--'}
                    </div>
                  </div>

                  {snapshot.uvIndex && (
                    <div className="rounded-xl border border-white/14 bg-white/12 px-3 py-2 backdrop-blur-md">
                      <div className="flex items-center gap-1 text-[10px] font-medium text-white/70">
                        <Sun className="h-3 w-3" />
                        <span>{t.weatherUv}</span>
                      </div>
                      <div className="mt-0.5 text-[16px] font-semibold tabular-nums">
                        {snapshot.uvIndex}
                      </div>
                    </div>
                  )}

                  {snapshot.vis && (
                    <div className="rounded-xl border border-white/14 bg-white/12 px-3 py-2 backdrop-blur-md">
                      <div className="flex items-center gap-1 text-[10px] font-medium text-white/70">
                        <Eye className="h-3 w-3" />
                        <span>{t.weatherVisibility}</span>
                      </div>
                      <div className="mt-0.5 text-[15px] font-semibold tabular-nums">
                        {snapshot.vis} km
                      </div>
                    </div>
                  )}

                  {(snapshot.sunrise || snapshot.sunset) && (
                    <div className="rounded-xl border border-white/14 bg-white/12 px-3 py-2 backdrop-blur-md">
                      <div className="flex items-center gap-1 text-[10px] font-medium text-white/70">
                        <Sunrise className="h-3 w-3" />
                        <span>
                          {t.weatherSunrise}/{t.weatherSunset}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[12px] font-semibold tabular-nums">
                        <span>{snapshot.sunrise || '--'}</span>
                        <span className="opacity-50">/</span>
                        <Sunset className="h-3 w-3 opacity-80" />
                        <span>{snapshot.sunset || '--'}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="relative z-10 w-full py-6 text-center text-sm opacity-90">
                {refreshing ? t.weatherLoading : errorMsg || t.weatherLoadFailed}
              </div>
            )}
          </div>
          {errorMsg && snapshot && <p className="mt-2 text-xs text-rose-500">{errorMsg}</p>}
        </div>

        {/* 城市搜索与 API 配置 */}
        <div className="space-y-3 px-5 pb-5">
          {(data.viewMode === undefined || data.viewMode === 'forecast') && (
            <div
              className={`rounded-[14px] border px-3.5 py-3 ${
                systemDark
                  ? 'border-white/[0.08] bg-white/[0.05]'
                  : 'border-black/[0.07] bg-white'
              }`}
            >
              <div
                className={`mb-2 text-[11.5px] font-medium ${
                  systemDark ? 'text-white/58' : 'text-[#6e6e73]'
                }`}
              >
                {t.weatherDetailSlotTitle}
              </div>
              <MacSegmentedControl<WeatherDetailSlot>
                dark={systemDark}
                value={data.detailSlot ?? 'overview'}
                onChange={(detailSlot) => onUpdate({ detailSlot })}
                options={[
                  { id: 'overview', label: t.weatherSlotOverview },
                  { id: 'metrics', label: t.weatherSlotMetrics },
                  { id: 'hourly', label: t.weatherSlotHourly },
                  { id: 'daily', label: t.weatherSlotDaily },
                  { id: 'sun', label: t.weatherSlotSun },
                ]}
              />
            </div>
          )}

          <form onSubmit={handleSearchCity} className="flex gap-2">
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder={t.weatherSearchPlaceholder}
              className={`flex-1 px-3 py-2 text-[13px] ${macFieldClass(systemDark)}`}
            />
            <button
              type="submit"
              disabled={searching}
              className={`inline-flex items-center justify-center rounded-[10px] px-4 py-2 text-white transition active:scale-[0.97] cursor-pointer disabled:opacity-50 ${
                systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
              }`}
            >
              <Search className="h-4 w-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={handleUseAutoLocation}
            className={`flex w-full items-center justify-between rounded-[11px] border px-3.5 py-2 text-[12px] font-medium transition active:scale-[0.99] cursor-pointer ${
              data.locationMode === 'auto'
                ? systemDark
                  ? 'border-[#0a84ff]/45 bg-[#0a84ff]/16 text-[#64b5ff]'
                  : 'border-[#007aff]/40 bg-[#007aff]/8 text-[#007aff]'
                : systemDark
                ? 'border-white/[0.08] bg-white/[0.05] text-white/75 hover:bg-white/[0.1]'
                : 'border-black/[0.07] bg-white text-[#3a3a3c] hover:bg-black/[0.03]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Navigation className="h-3.5 w-3.5" />
              {t.weatherUseAutoLocation}
            </span>
            {data.locationMode === 'auto' && <span>{t.weatherAutoActive}</span>}
          </button>

          {searchError && (
            <p className={`text-[12px] ${systemDark ? 'text-[#ff453a]' : 'text-[#ff3b30]'}`}>
              {searchError}
            </p>
          )}

          {cityResults.length > 0 && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {cityResults.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => handleSelectCity(city)}
                  className={`flex w-full items-center justify-between rounded-[11px] border px-3.5 py-2 text-left transition cursor-pointer ${
                    systemDark
                      ? 'border-white/[0.08] bg-white/[0.05] hover:border-[#0a84ff] hover:bg-[#0a84ff]/12'
                      : 'border-black/[0.07] bg-white hover:border-[#007aff] hover:bg-[#007aff]/6'
                  }`}
                >
                  <div>
                    <div className="text-[12.5px] font-semibold">{city.name}</div>
                    <div className={`text-[11px] ${systemDark ? 'text-white/50' : 'text-[#8e8e93]'}`}>
                      {city.adm2 !== city.name ? `${city.adm2}, ` : ''}
                      {city.adm1}
                    </div>
                  </div>
                  <span className={`font-mono text-[11px] ${systemDark ? 'text-white/45' : 'text-[#8e8e93]'}`}>
                    {city.id}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className={`border-t pt-3 ${systemDark ? 'border-white/[0.08]' : 'border-black/[0.07]'}`}>
            <button
              type="button"
              onClick={() => setShowApiConfig((v) => !v)}
              className={`flex w-full items-center justify-between text-[12px] font-medium transition cursor-pointer ${
                systemDark ? 'text-white/60 hover:text-white' : 'text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              <span>{t.weatherApiConfig}</span>
              {showApiConfig ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {showApiConfig && (
              <form onSubmit={handleSaveApiConfig} className="mt-2.5 space-y-2">
                <input
                  type="text"
                  value={hostDraft}
                  onChange={(e) => setHostDraft(e.target.value)}
                  placeholder={t.weatherApiHostPlaceholder}
                  className={`w-full px-3 py-1.5 text-[12px] ${macFieldClass(systemDark)}`}
                />
                <input
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder={t.weatherApiKeyPlaceholder}
                  className={`w-full px-3 py-1.5 text-[12px] ${macFieldClass(systemDark)}`}
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className={`rounded-[9px] px-4 py-1.5 text-[12px] font-medium text-white transition active:scale-[0.97] cursor-pointer ${
                      systemDark ? 'bg-[#0a84ff] hover:bg-[#0071e3]' : 'bg-[#007aff] hover:bg-[#0066d6]'
                    }`}
                  >
                    {t.save}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
