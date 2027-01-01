import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WeatherClimateAverages, WeatherSnapshot } from '../../types';
import {
  fetchWeatherSnapshot,
  isWeatherCacheFresh,
  resetWeatherRequestGuardsForTest,
} from '../weather';

const BASE_NOW_PAYLOAD = {
  code: '200',
  now: {
    temp: '22',
    text: '晴',
    icon: '100',
    feelsLike: '21',
    humidity: '55',
  },
};

const BASE_DAILY_PAYLOAD = {
  code: '200',
  daily: [
    {
      fxDate: '2027-01-01',
      tempMax: '24',
      tempMin: '16',
      iconDay: '100',
      textDay: '晴',
    },
  ],
};

const BASE_HOURLY_PAYLOAD = {
  code: '200',
  hourly: [
    {
      fxTime: '2027-01-01T12:00+08:00',
      temp: '22',
      icon: '100',
      text: '晴',
      windSpeed: '10',
      humidity: '55',
      pressure: '1013',
    },
  ],
};

function makeJsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
  });
}

describe('platform/weather guards', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    resetWeatherRequestGuardsForTest();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('isWeatherCacheFresh does not permanently expire snapshots missing optional fields', () => {
    const fresh: WeatherSnapshot = {
      location: '苏州',
      coord: '120.75,31.66',
      temp: '22',
      tempMax: '24',
      tempMin: '16',
      text: '晴',
      icon: '100',
      feelsLike: '21',
      humidity: '55',
      aqi: '35',
      hourly: [
        {
          fxTime: '2027-01-01T12:00+08:00',
          temp: '22',
          icon: '100',
          text: '晴',
          windSpeed: '10',
          humidity: '55',
          pressure: '1013',
        },
      ],
      daily: [
        {
          fxDate: '2027-01-01',
          tempMax: '24',
          tempMin: '16',
          iconDay: '100',
          textDay: '晴',
        },
      ],
      alerts: [
        {
          id: 'w1',
          title: '大风蓝色预警',
          text: '注意防风',
        },
      ],
      updatedAt: Date.now(),
    };

    expect(isWeatherCacheFresh(fresh)).toBe(true);
  });

  it('deduplicates concurrent fetchWeatherSnapshot calls for the same target', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v7/weather/now')) return makeJsonResponse(BASE_NOW_PAYLOAD);
      if (url.includes('/v7/weather/7d')) return makeJsonResponse(BASE_DAILY_PAYLOAD);
      if (url.includes('/v7/weather/24h')) return makeJsonResponse(BASE_HOURLY_PAYLOAD);
      if (url.includes('/v7/minutely/5m')) return makeJsonResponse({ code: '200', minutely: [] });
      if (url.includes('/v7/warning/now')) return makeJsonResponse({ code: '200', warning: [] });
      if (url.includes('/airquality/v1/current/')) {
        return makeJsonResponse({
          indexes: [
            {
              code: 'qaqi',
              aqi: 30,
              aqiDisplay: '30',
              category: '优',
              primaryPollutant: { code: 'pm2p5', name: 'PM2.5' },
            },
          ],
          pollutants: [{ code: 'pm2p5', concentration: { value: 12 } }],
        });
      }
      if (url.includes('archive-api.open-meteo.com')) {
        return makeJsonResponse({ error: true }, 429, { 'Retry-After': '120' });
      }
      return makeJsonResponse({ code: '404' }, 404);
    });

    const params = {
      locationMode: 'custom' as const,
      customLocationId: '101190402',
      customLocationName: '常熟',
      apiHost: 'test.re.qweatherapi.com',
      apiKey: 'demo-key-123456',
      coord: '120.75,31.66',
    };

    const results = await Promise.all([
      fetchWeatherSnapshot(params),
      fetchWeatherSnapshot(params),
      fetchWeatherSnapshot(params),
    ]);

    expect(results).toHaveLength(3);
    expect(results[0].aqi).toBe('30');
    expect(results[0].aqiPollutants?.pm2p5).toBe('12');

    const nowCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/v7/weather/now'));
    const archiveCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('archive-api.open-meteo.com')
    );
    expect(nowCalls).toHaveLength(1);
    expect(archiveCalls).toHaveLength(1);

    const archiveInit = archiveCalls[0][1] as RequestInit & { priority?: string };
    expect(archiveInit.priority).toBe('low');
  });

  it('circuit-breaks air quality requests after 403 and backs off archive API after 429', async () => {
    const staleClimate: WeatherClimateAverages = {
      updatedAt: 1,
      dayKey: '01-01',
      yearsSpan: '2016–2025',
      todayAvgHigh: 10,
      todayAvgLow: 2,
      todayRangeMin: -3,
      todayRangeMax: 15,
      todayAvgPrecip: 1.2,
      monthly: Array.from({ length: 12 }, (_, idx) => ({
        month: idx + 1,
        avgHigh: 20,
        avgLow: 10,
        avgPrecip: 50,
      })),
    };

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v7/weather/now')) return makeJsonResponse(BASE_NOW_PAYLOAD);
      if (url.includes('/v7/weather/7d')) return makeJsonResponse(BASE_DAILY_PAYLOAD);
      if (url.includes('/v7/weather/24h')) return makeJsonResponse(BASE_HOURLY_PAYLOAD);
      if (url.includes('/v7/minutely/5m')) return makeJsonResponse({ code: '200', minutely: [] });
      if (url.includes('/v7/warning/now')) return makeJsonResponse({ code: '200', warning: [] });
      if (url.includes('/airquality/v1/current/')) return makeJsonResponse({}, 403);
      if (url.includes('/v7/air/now')) return makeJsonResponse({}, 403);
      if (url.includes('archive-api.open-meteo.com')) {
        return makeJsonResponse({}, 429, { 'Retry-After': '300' });
      }
      return makeJsonResponse({}, 404);
    });

    const params = {
      locationMode: 'custom' as const,
      customLocationId: '101190402',
      customLocationName: '常熟',
      apiHost: 'test.re.qweatherapi.com',
      apiKey: 'demo-key-123456',
      coord: '120.75,31.66',
      existingClimate: staleClimate,
    };

    const first = await fetchWeatherSnapshot(params);
    expect(first.aqi).toBeUndefined();
    expect(first.climateAverages).toEqual(staleClimate);

    await fetchWeatherSnapshot(params);

    const airV1Calls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/airquality/v1/current/')
    );
    const airV7Calls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/v7/air/now'));
    const archiveCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('archive-api.open-meteo.com')
    );

    expect(airV1Calls).toHaveLength(1);
    expect(airV7Calls).toHaveLength(1);
    expect(archiveCalls).toHaveLength(1);
  });
});
