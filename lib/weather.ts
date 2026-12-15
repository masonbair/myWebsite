import type { Place } from "./now";

const GEOCODE = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST = "https://api.open-meteo.com/v1/forecast";
const TIMEOUT_MS = 4_000;
// The board rebuilds hourly; a city's position never changes, and half an hour is fresh enough for "8° and cloudy".
const PLACE_CACHE_S = 30 * 86_400;
const WEATHER_CACHE_S = 1_800;

export type WeatherKind = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";
export type Weather = { tempC: number; kind: WeatherKind; words: string; day: boolean };

// WMO weather codes, as Open-Meteo sends them: https://open-meteo.com/en/docs#weather_variable_documentation
const KINDS: [number[], WeatherKind, string][] = [
  [[0], "clear", "clear"],
  [[1, 2], "partly", "partly cloudy"],
  [[3], "cloudy", "cloudy"],
  [[45, 48], "fog", "foggy"],
  [[51, 53, 55, 56, 57], "drizzle", "drizzly"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "rain", "rainy"],
  [[71, 73, 75, 77, 85, 86], "snow", "snowy"],
  [[95, 96, 99], "storm", "stormy"],
];

/** Turns Open-Meteo's current conditions into a temperature and a word; null for a code it doesn't know. */
export function readWeather(current: { temperature_2m?: number; weather_code?: number; is_day?: number }): Weather | null {
  const { temperature_2m: t, weather_code: code, is_day: isDay } = current;
  const hit = KINDS.find(([codes]) => code !== undefined && codes.includes(code));
  if (typeof t !== "number" || !hit) return null;
  const day = isDay !== 0;
  return { tempC: Math.round(t), kind: hit[1], words: hit[1] === "clear" && !day ? "clear night" : hit[2], day };
}

type GeoResult = { latitude: number; longitude: number; country?: string; admin1?: string; population?: number };

/** The search result in the right country, preferring a region match, then the biggest town of that name. */
export function pickPlace(results: GeoResult[], place: { country: string; region: string }): GeoResult | null {
  const same = (a = "", b = "") => a.toLowerCase() === b.toLowerCase();
  const inCountry = results.filter((r) => same(r.country, place.country));
  const inRegion = place.region ? inCountry.filter((r) => (r.admin1 ?? "").toLowerCase().includes(place.region.toLowerCase())) : [];
  const pool = inRegion.length > 0 ? inRegion : inCountry;
  return pool.sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0] ?? null;
}

const get = (url: string, cacheS: number, fetchFn: typeof fetch) =>
  fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: cacheS } } as RequestInit).then((r) => {
    if (!r.ok) throw new Error(`open-meteo ${r.status}`);
    return r.json();
  });

/** The weather now in Mason's city; null for a private place, since the weather could narrow down a city the page hides. */
export async function getWeather(place: Place | null, fetchFn: typeof fetch = fetch): Promise<Weather | null> {
  if (!place?.city || place.private) return null;
  const geo = (await get(`${GEOCODE}?name=${encodeURIComponent(place.city)}&count=10&language=en&format=json`, PLACE_CACHE_S, fetchFn)) as { results?: GeoResult[] };
  const spot = pickPlace(geo.results ?? [], place);
  if (!spot) return null;
  const lat = spot.latitude.toFixed(2);
  const lon = spot.longitude.toFixed(2);
  const body = (await get(`${FORECAST}?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day`, WEATHER_CACHE_S, fetchFn)) as { current?: object };
  return body.current ? readWeather(body.current) : null;
}
