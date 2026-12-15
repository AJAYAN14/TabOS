import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Droplets,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  Thermometer,
  X,
} from 'lucide-react';
import type { WeatherWidgetData } from '../../types';
import { useT } from '../../i18n';
import {
  fetchWeatherSnapshot,
  getWeatherTheme,
  searchWeatherCities,
  type WeatherCityOption,
} from '../../platform/weather';
import { Modal } from '../ui/Modal';
import { WeatherIcon } from '../widgets/WeatherWidget';

interface WeatherModalProps {
  open: boolean;
  data: WeatherWidgetData | null;
  onUpdate: (patch: Partial<WeatherWidgetData>) => void;
  onClose: () => void;
}

export const WeatherModal: React.FC<WeatherModalProps> = ({ open, data, onUpdate, onClose }) => {
  const t = useT();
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

  if (!open || !data) return null;

  const snapshot = data.cached ?? null;
  const theme = getWeatherTheme(snapshot?.icon);

  const runRefresh = async (nextConfig?: Partial<WeatherWidgetData>) => {
    const merged = { ...data, ...nextConfig };
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const fresh = await fetchWeatherSnapshot({
        locationMode: merged.locationMode,
        customLocationId: merged.customLocationId,
        customLocationName: merged.customLocationName,
        apiHost: merged.apiHost,
        apiKey: merged.apiKey,
      });
      onUpdate({ ...nextConfig, cached: fresh });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg === 'MISSING_CONFIG' ? t.weatherMissingConfig : t.weatherLoadFailed);
      if (nextConfig) onUpdate(nextConfig);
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
    void runRefresh({
      locationMode: 'custom',
      customLocationId: city.id,
      customLocationName: city.name,
    });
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

  return (
    <Modal open={open} onClose={onClose} hideHeader maxWidthClass="max-w-[500px]" bodyClassName="p-0">
      <div className="flex flex-col bg-[#f9faff] text-[#363636]">
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#6946ff]" />
            <h2 className="text-sm font-semibold text-[#363636]">
              {snapshot?.location || t.weatherLocal}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void runRefresh()}
              aria-label={t.weatherRefresh}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="px-6 pb-4">
          <div
            className="flex items-center justify-between rounded-2xl px-6 py-5 text-white shadow-md"
            style={{ background: theme.gradient }}
          >
            {snapshot ? (
              <>
                <div>
                  <div className="flex items-baseline gap-3">
                    <span
                      className="text-5xl font-light leading-none tabular-nums"
                      style={{ fontFamily: '"Barlow", sans-serif' }}
                    >
                      {snapshot.temp}°
                    </span>
                    <span className="text-base font-medium opacity-95">{snapshot.text}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs opacity-85">
                    <span>
                      H: {snapshot.tempMax}° · L: {snapshot.tempMin}°
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Thermometer className="h-3.5 w-3.5" />
                      {t.weatherFeelsLike} {snapshot.feelsLike}°
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Droplets className="h-3.5 w-3.5" />
                      {t.weatherHumidity} {snapshot.humidity}%
                    </span>
                  </div>
                </div>
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15">
                  <WeatherIcon kind={theme.kind} className="h-9 w-9" />
                </div>
              </>
            ) : (
              <div className="w-full py-4 text-center text-sm opacity-90">
                {refreshing ? t.weatherLoading : errorMsg || t.weatherLoadFailed}
              </div>
            )}
          </div>
          {errorMsg && snapshot && <p className="mt-2 text-xs text-rose-500">{errorMsg}</p>}
        </div>

        <div className="space-y-3 px-6 pb-5">
          <form onSubmit={handleSearchCity} className="flex gap-2">
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder={t.weatherSearchPlaceholder}
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
            />
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center justify-center rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-4 py-2 text-white transition cursor-pointer disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={handleUseAutoLocation}
            className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
              data.locationMode === 'auto'
                ? 'border-[#6946ff]/40 bg-[#f2f4ff] text-[#6946ff]'
                : 'border-slate-200 bg-white text-[#555b70] hover:bg-slate-50'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Navigation className="h-3.5 w-3.5" />
              {t.weatherUseAutoLocation}
            </span>
            {data.locationMode === 'auto' && <span>{t.weatherAutoActive}</span>}
          </button>

          {searchError && <p className="text-xs text-rose-500">{searchError}</p>}

          {cityResults.length > 0 && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {cityResults.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => handleSelectCity(city)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-left hover:border-[#6946ff] hover:bg-[#f7f5ff] transition cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#363636]">{city.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {city.adm2 !== city.name ? `${city.adm2}, ` : ''}
                      {city.adm1}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{city.id}</span>
                </button>
              ))}
            </div>
          )}

          <div className="border-t border-slate-200/70 pt-3">
            <button
              type="button"
              onClick={() => setShowApiConfig((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-medium text-slate-500 hover:text-[#363636] transition cursor-pointer"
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
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#363636] outline-none focus:border-[#6946ff]"
                />
                <input
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder={t.weatherApiKeyPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#363636] outline-none focus:border-[#6946ff]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-4 py-1.5 text-xs font-medium text-white transition cursor-pointer"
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
