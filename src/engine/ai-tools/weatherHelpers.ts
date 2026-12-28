import type { SavedWeatherCity, WeatherSnapshot, WeatherWidgetData } from '../../types';
import { getLocalDateKey } from '../todo';
import {
  getWeatherIconKind,
  isNightTime,
  resolveWeatherCredentials,
  WEATHER_CACHE_TTL_MS,
} from '../../platform/weather';
import type { AiWorkspaceSnapshot } from './types';

export function formatLocalDateTime(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${getLocalDateKey(d)} ${hh}:${mm}`;
}

export function isSnapshotFreshAt(snap: WeatherSnapshot | null | undefined, nowMs: number): boolean {
  if (!snap || typeof snap.updatedAt !== 'number') return false;
  if (!Array.isArray(snap.hourly) || !Array.isArray(snap.daily)) return false;
  return nowMs - snap.updatedAt < WEATHER_CACHE_TTL_MS;
}

export function pickPrimaryWeatherSnapshot(
  widgets: readonly WeatherWidgetData[]
): WeatherSnapshot | null {
  let latest: WeatherSnapshot | null = null;
  for (const w of widgets) {
    const snap = w.cached;
    if (!snap || !snap.temp) continue;
    if (!latest || (snap.updatedAt ?? 0) > (latest.updatedAt ?? 0)) {
      latest = snap;
    }
  }
  return latest;
}

export function pickWeatherCredentials(widgets: readonly WeatherWidgetData[]): {
  apiHost: string;
  apiKey: string;
} {
  const apiHost = widgets.find((w) => Boolean(w.apiHost?.trim()))?.apiHost;
  const apiKey = widgets.find((w) => Boolean(w.apiKey?.trim()))?.apiKey;
  return resolveWeatherCredentials({ apiHost, apiKey });
}

export function buildWeatherSummaryLine(snapshot: AiWorkspaceSnapshot, nowMs: number): string | null {
  if (snapshot.weatherWidgets === undefined && snapshot.weatherCities === undefined) {
    return null;
  }
  const widgets = snapshot.weatherWidgets ?? [];
  const cities = snapshot.weatherCities ?? [];
  const latestWidgetSnap = pickPrimaryWeatherSnapshot(widgets);

  if (latestWidgetSnap) {
    const updatedText = formatLocalDateTime(latestWidgetSnap.updatedAt);
    const flags: string[] = [];
    if (!isSnapshotFreshAt(latestWidgetSnap, nowMs)) {
      flags.push('缓存已过期，需要最新数据可调用 query_weather 刷新');
    }
    if (latestWidgetSnap.isFallbackLocation) {
      flags.push('当前为定位失败兜底城市');
    }
    const suffix = flags.length > 0 ? `，${flags.join('；')}` : '';
    return `当前天气小组件：${latestWidgetSnap.location} ${latestWidgetSnap.temp}°C ${latestWidgetSnap.text}，今日 ${latestWidgetSnap.tempMin}°C~${latestWidgetSnap.tempMax}°C（更新于 ${updatedText}${suffix}）`;
  }

  if (widgets.length > 0 || cities.length > 0) {
    return '当前天气小组件：暂无缓存数据（如用户询问天气，请调用 query_weather 获取）';
  }

  return '当前天气小组件：未添加（如用户询问天气，可调用 query_weather 尝试查询或提示用户添加并配置天气小组件）';
}

export function stripCityAdminSuffix(name: string): string {
  return name.replace(/(?:市|省|自治区|特别行政区|区|县)$/u, '');
}

export function getCityMatchScore(candidate: string | undefined, query: string): number {
  if (!candidate) return 0;
  const a = candidate.trim().toLowerCase();
  const b = query.trim().toLowerCase();
  if (!a || !b) return 0;
  if (a === b) return 3;
  const sa = stripCityAdminSuffix(a);
  const sb = stripCityAdminSuffix(b);
  if (sa && sb && sa === sb) return 2;
  if (b.length >= 2 && a.includes(b)) return 1;
  if (a.length >= 2 && b.includes(a)) return 1;
  return 0;
}

export function findMatchingWeatherWidget(
  widgets: readonly WeatherWidgetData[],
  city: string
): WeatherWidgetData | undefined {
  let best: WeatherWidgetData | undefined;
  let bestScore = 0;
  for (const w of widgets) {
    const score = Math.max(
      getCityMatchScore(w.customLocationName, city),
      getCityMatchScore(w.cached?.location, city)
    );
    if (score > bestScore) {
      bestScore = score;
      best = w;
    } else if (
      score > 0 &&
      score === bestScore &&
      (w.cached?.updatedAt ?? 0) > (best?.cached?.updatedAt ?? 0)
    ) {
      best = w;
    }
  }
  return best;
}

export function findMatchingSavedCity(
  cities: readonly SavedWeatherCity[],
  city: string
): SavedWeatherCity | undefined {
  let best: SavedWeatherCity | undefined;
  let bestScore = 0;
  for (const c of cities) {
    const score = Math.max(
      getCityMatchScore(c.name, city),
      getCityMatchScore(c.cached?.location, city),
      getCityMatchScore(c.adm2, city)
    );
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export function parseMaxWindScale(windScale?: string): number {
  if (!windScale) return NaN;
  const nums = windScale.match(/\d+/g);
  if (!nums || nums.length === 0) return NaN;
  return Math.max(...nums.map((n) => Number(n)).filter((n) => Number.isFinite(n)));
}

/**
 * 基于实时天气快照与当前时间戳动态计算关怀提示线索。
 */
export function buildWeatherCareHints(
  snap: WeatherSnapshot,
  nowMs: number = Date.now()
): string[] {
  const hints: string[] = [];
  const isNight = isNightTime(snap.icon, snap.sunrise, snap.sunset, new Date(nowMs));
  const currentKind = getWeatherIconKind(snap.icon, isNight);
  const currentlyWet =
    currentKind === 'rain' || currentKind === 'storm' || currentKind === 'snow';

  if (currentKind === 'storm') {
    hints.push('当前有雷雨，尽量留在室内并注意关窗与出行安全');
  } else if (currentKind === 'rain') {
    hints.push('当前正在下雨，出门记得带伞、注意路面湿滑');
  } else if (currentKind === 'snow') {
    hints.push('当前正在降雪，注意防寒保暖和路面防滑');
  }

  if (!currentlyWet) {
    const minutelyItems = snap.minutely?.items ?? [];
    const rainSoon = minutelyItems.some((item) => {
      const fxMs = Date.parse(item.fxTime);
      const precipVal = Number(item.precip);
      return (
        Number.isFinite(fxMs) &&
        fxMs >= nowMs - 5 * 60_000 &&
        fxMs <= nowMs + 120 * 60_000 &&
        Number.isFinite(precipVal) &&
        precipVal >= 0.05
      );
    });

    if (rainSoon) {
      hints.push('未来2小时内可能有降水，出门建议随身带伞');
    } else {
      const hourly = snap.hourly ?? [];
      const futureHorizonMs = nowMs + 12 * 3600_000;
      for (const slot of hourly) {
        const fxMs = Date.parse(slot.fxTime);
        if (!Number.isFinite(fxMs) || fxMs <= nowMs || fxMs > futureHorizonMs) continue;
        const slotKind = getWeatherIconKind(slot.icon, isNight);
        const isWetSlot = slotKind === 'rain' || slotKind === 'storm' || slotKind === 'snow';
        const popVal = slot.pop !== undefined ? Number(slot.pop) : NaN;
        if ((Number.isFinite(popVal) && popVal >= 40) || isWetSlot) {
          const hours = Math.max(1, Math.round((fxMs - nowMs) / 3600_000));
          const popText = Number.isFinite(popVal) ? `（概率约 ${Math.round(popVal)}%）` : '';
          hints.push(`约 ${hours} 小时后可能降水${popText}，提前备好雨具`);
          break;
        }
      }
    }
  }

  const tempNum = Number(snap.temp);
  if (Number.isFinite(tempNum) && tempNum >= 31) {
    hints.push(`气温偏高（${tempNum}°C），注意防暑降温并及时补水`);
  } else if (Number.isFinite(tempNum) && tempNum <= 7) {
    hints.push(`气温偏低（${tempNum}°C），外出记得添衣保暖、注意护手`);
  }

  const maxNum = Number(snap.tempMax);
  const minNum = Number(snap.tempMin);
  if (Number.isFinite(maxNum) && Number.isFinite(minNum) && maxNum - minNum >= 10) {
    hints.push(
      `今日昼夜温差达 ${Math.round(maxNum - minNum)}°C（${minNum}~${maxNum}°C），建议分层穿搭以防着凉`
    );
  }

  const humidityNum = Number(snap.humidity);
  if (Number.isFinite(humidityNum)) {
    if (humidityNum <= 35) {
      hints.push(`空气偏干（湿度 ${Math.round(humidityNum)}%），记得多喝温水并注意皮肤保湿`);
    } else if (humidityNum >= 80) {
      hints.push(`空气湿度较高（${Math.round(humidityNum)}%），注意防潮通风`);
    }
  }

  const uvNum = Number(snap.uvIndex);
  if (!isNight && Number.isFinite(uvNum) && uvNum >= 7) {
    hints.push(`当前紫外线较强（指数 ${Math.round(uvNum)}），外出建议做好防晒`);
  }

  const aqiNum = Number(snap.aqi);
  if (Number.isFinite(aqiNum) && aqiNum > 100) {
    const categoryText = snap.aqiCategory ? `，${snap.aqiCategory}` : '';
    hints.push(`空气质量欠佳（AQI ${Math.round(aqiNum)}${categoryText}），建议减少开窗、外出佩戴口罩`);
  } else if (currentKind === 'haze' || currentKind === 'dust') {
    hints.push(`当前有${snap.text || '雾霾或沙尘'}，外出建议做好防护`);
  }

  const maxWindScale = parseMaxWindScale(snap.windScale);
  if (Number.isFinite(maxWindScale) && maxWindScale >= 6) {
    hints.push(`风力较大（${snap.windScale}级），外出注意防风与安全`);
  }

  return hints;
}

export function serializeWeatherSnapshot(
  snap: WeatherSnapshot,
  nowMs: number,
  meta: {
    source: 'widget' | 'saved_city' | 'remote_lookup';
    refreshed: boolean;
    warning?: string;
  }
): string {
  const careHints = buildWeatherCareHints(snap, nowMs);
  return JSON.stringify({
    ok: true,
    source: meta.source,
    location: snap.location,
    isFallbackLocation: Boolean(snap.isFallbackLocation),
    updatedAt: formatLocalDateTime(snap.updatedAt),
    stale: !isSnapshotFreshAt(snap, nowMs),
    refreshed: meta.refreshed,
    ...(meta.warning ? { warning: meta.warning } : {}),
    careHints,
    current: {
      temp: snap.temp,
      feelsLike: snap.feelsLike,
      text: snap.text,
      tempMax: snap.tempMax,
      tempMin: snap.tempMin,
      humidity: snap.humidity,
      windDir: snap.windDir,
      windScale: snap.windScale,
      windSpeed: snap.windSpeed,
      precip: snap.precip,
      uvIndex: snap.uvIndex,
      vis: snap.vis,
      pressure: snap.pressure,
      sunrise: snap.sunrise,
      sunset: snap.sunset,
      aqi: snap.aqi,
      aqiCategory: snap.aqiCategory,
      aqiPrimary: snap.aqiPrimary,
    },
    ...(snap.minutely
      ? {
          minutely: {
            summary: snap.minutely.summary,
            updateTime: snap.minutely.updateTime,
          },
        }
      : {}),
    hourly: (snap.hourly ?? []).slice(0, 24).map((h) => ({
      time: h.fxTime,
      temp: h.temp,
      text: h.text,
      pop: h.pop,
    })),
    daily: (snap.daily ?? []).slice(0, 7).map((d) => ({
      date: d.fxDate,
      tempMax: d.tempMax,
      tempMin: d.tempMin,
      textDay: d.textDay,
      textNight: d.textNight,
      precip: d.precip,
      uvIndex: d.uvIndex,
      windScaleDay: d.windScaleDay,
      sunrise: d.sunrise,
      sunset: d.sunset,
    })),
  });
}

export function formatWeatherCoord(lon?: string, lat?: string): string | undefined {
  const lonNum = Number(lon);
  const latNum = Number(lat);
  if (!Number.isFinite(lonNum) || !Number.isFinite(latNum)) return undefined;
  return `${lonNum.toFixed(2)},${latNum.toFixed(2)}`;
}
