import type { BatteryState, WeatherData, WeatherForecastDay } from '../types/os';

export function formatClockTime(
  date: Date,
  use24Hour: boolean,
  includeSeconds: boolean
): string {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const rawHours = date.getHours();
  const mins = pad2(date.getMinutes());
  const secs = pad2(date.getSeconds());

  if (use24Hour) {
    return includeSeconds ? `${pad2(rawHours)}:${mins}:${secs}` : `${pad2(rawHours)}:${mins}`;
  }

  const period = rawHours >= 12 ? 'PM' : 'AM';
  const h12 = rawHours % 12 || 12;
  return includeSeconds ? `${h12}:${mins}:${secs} ${period}` : `${h12}:${mins} ${period}`;
}

export function formatBatteryDisplay(battery: BatteryState): string {
  const icon = battery.charging ? '⚡' : '🔋';
  return `${icon} ${Math.max(0, Math.min(100, Math.round(battery.level)))}%`;
}

export function weatherCodeToInfo(code: number, isDay = true): { condition: string; icon: string } {
  if (code === 0) return { condition: isDay ? 'Sunny' : 'Clear', icon: isDay ? '☀️' : '🌙' };
  if (code === 1 || code === 2) return { condition: 'Partly cloudy', icon: isDay ? '⛅' : '☁️' };
  if (code === 3) return { condition: 'Cloudy', icon: '☁️' };
  if (code === 45 || code === 48) return { condition: 'Foggy', icon: '🌫️' };
  if ([51, 53, 55, 56, 57].includes(code)) return { condition: 'Drizzle', icon: '🌦️' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { condition: 'Rain', icon: '🌧️' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { condition: 'Snow', icon: '❄️' };
  if ([95, 96, 99].includes(code)) return { condition: 'Thunderstorm', icon: '⛈️' };
  return { condition: 'Clear', icon: '☀️' };
}

export function buildForecastDays(
  dates: string[],
  maxTemps: number[],
  minTemps: number[],
  codes: number[]
): WeatherForecastDay[] {
  const days: WeatherForecastDay[] = [];
  for (let i = 0; i < Math.min(4, dates.length); i++) {
    const d = new Date(`${dates[i]}T12:00:00`);
    const label = Number.isNaN(d.getTime())
      ? `D${i + 1}`
      : d.toLocaleDateString('en-US', { weekday: 'short' });
    days.push({
      day: label,
      maxTemp: Math.round(maxTemps[i] ?? 28),
      minTemp: Math.round(minTemps[i] ?? 20),
      icon: weatherCodeToInfo(codes[i] ?? 0, true).icon,
    });
  }
  return days;
}

export const DEFAULT_WEATHER: WeatherData = {
  city: 'Bhubaneswar',
  region: 'Odisha, India',
  lat: 20.2961,
  lon: 85.8245,
  temp: 28,
  humidity: 58,
  windKmh: 11,
  weatherCode: 0,
  condition: 'Sunny',
  icon: '☀️',
  forecast: [
    { day: 'Thu', maxTemp: 30, minTemp: 21, icon: '☀️' },
    { day: 'Fri', maxTemp: 29, minTemp: 20, icon: '⛅' },
    { day: 'Sat', maxTemp: 31, minTemp: 22, icon: '☀️' },
    { day: 'Sun', maxTemp: 27, minTemp: 19, icon: '🌦️' },
  ],
  updatedAt: 0,
};

export async function fetchLiveWeather(
  lat: number,
  lon: number,
  city: string,
  region: string
): Promise<WeatherData> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lon)}` +
    `&current=temperature_2m,relative_humidity_2m,is_day,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
    `&timezone=auto&forecast_days=5`;

  const res = await fetch(url);
  if (!res.ok) throw new Error('Weather API failed');
  const data = (await res.json()) as {
    current?: {
      temperature_2m?: number;
      relative_humidity_2m?: number;
      is_day?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
    daily?: {
      time?: string[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      weather_code?: number[];
    };
  };

  const cur = data.current || {};
  const code = cur.weather_code ?? 0;
  const isDay = (cur.is_day ?? 1) === 1;
  const info = weatherCodeToInfo(code, isDay);

  const daily = data.daily || {};
  const forecast = buildForecastDays(
    (daily.time || []).slice(1, 5),
    (daily.temperature_2m_max || []).slice(1, 5),
    (daily.temperature_2m_min || []).slice(1, 5),
    (daily.weather_code || []).slice(1, 5)
  );

  return {
    city,
    region,
    lat,
    lon,
    temp: Math.round(cur.temperature_2m ?? 28),
    humidity: Math.round(cur.relative_humidity_2m ?? 60),
    windKmh: Math.round(cur.wind_speed_10m ?? 10),
    weatherCode: code,
    condition: info.condition,
    icon: info.icon,
    forecast: forecast.length ? forecast : DEFAULT_WEATHER.forecast,
    updatedAt: Date.now(),
  };
}

export async function searchWeatherCities(query: string): Promise<
  Array<{ name: string; region: string; lat: number; lon: number }>
> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      name: string;
      admin1?: string;
      country?: string;
      latitude: number;
      longitude: number;
    }>;
  };
  return (data.results || []).map((r) => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}
