import { unstable_cache } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import countryNames from "@/apps/collector/src/place/countries.json";
import { pastPlaces, type PastPlace } from "@/content/places";
import { hasDatabase } from "@/lib/photos/placed";
import { serviceClient } from "@/lib/supabase/server";

const HOUR_MS = 60 * 60_000;
/** A stay shorter than this (a layover, a drive through) does not count as a visit. */
export const MIN_STAY_MS = 5 * HOUR_MS;
// The phone re-sends every 6 hours, so a longer silence means it was off and that time is unknown.
const MAX_GAP_MS = 12 * HOUR_MS;

/** One saved place ping; city is null inside a private place. */
export type Ping = { city: string | null; region: string; country: string; private: boolean; updatedAt: string };

export type CityStat = { city: string; country: string; ms: number; stays: number; firstSeen: string | null; lastSeen: string | null };
export type CountryStat = { country: string; lastSeen: string | null };
export type PlaceStats = { countries: CountryStat[]; cities: CityStat[] };

// The phone's lookup names these as countries; Mason counts them as part of the country that owns them.
const TERRITORY_OWNERS: Record<string, string> = {
  "puerto rico": "United States",
  guam: "United States",
  "u.s. virgin islands": "United States",
  "united states virgin islands": "United States",
  "american samoa": "United States",
  "northern mariana islands": "United States",
  gibraltar: "United Kingdom",
  bermuda: "United Kingdom",
  "cayman islands": "United Kingdom",
  "british virgin islands": "United Kingdom",
  "turks and caicos islands": "United Kingdom",
  anguilla: "United Kingdom",
  montserrat: "United Kingdom",
  "falkland islands": "United Kingdom",
  "isle of man": "United Kingdom",
  jersey: "United Kingdom",
  guernsey: "United Kingdom",
};

export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

type Stay = { city: string | null; country: string; start: number; end: number };

/** Same-place runs of pings; the silence before a ping in another country is the flight, so it adds no time. */
export function toStays(pings: Ping[], now: number): Stay[] {
  const sorted = [...pings].sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt));
  const stays: Stay[] = [];
  sorted.forEach((p, i) => {
    const start = Date.parse(p.updatedAt);
    const after = sorted[i + 1];
    const crossesBorder = after !== undefined && norm(after.country) !== norm(p.country);
    const next = after ? Date.parse(after.updatedAt) : now;
    const end = crossesBorder ? start : start + Math.max(0, Math.min(next - start, MAX_GAP_MS));
    const city = p.private ? null : p.city;
    const last = stays.at(-1);
    if (last && last.city === city && norm(last.country) === norm(p.country) && last.end === start) last.end = end;
    else stays.push({ city, country: p.country, start, end });
  });
  return stays;
}

const iso = (ms: number) => new Date(ms).toISOString();

/** Countries and cities from stays of MIN_STAY_MS or more, plus Mason's listed past places; private places add only their country. */
export function buildPlaceStats(pings: Ping[], past: PastPlace[], now: number): PlaceStats {
  const countries = new Map<string, CountryStat>();
  const cities = new Map<string, CityStat>();
  for (const stay of toStays(pings, now)) {
    if (stay.end - stay.start < MIN_STAY_MS) continue;
    const owner = TERRITORY_OWNERS[norm(stay.country)];
    const s = owner ? { ...stay, country: owner } : stay;
    const seen = iso(s.end);
    countries.set(norm(s.country), { country: s.country, lastSeen: seen });
    if (!s.city) continue;
    const key = `${norm(s.city)}|${norm(s.country)}`;
    const c = cities.get(key) ?? { city: s.city, country: s.country, ms: 0, stays: 0, firstSeen: iso(s.start), lastSeen: seen };
    cities.set(key, { ...c, ms: c.ms + s.end - s.start, stays: c.stays + 1, lastSeen: seen });
  }
  for (const p of past) {
    if (!countries.has(norm(p.country))) countries.set(norm(p.country), { country: p.country, lastSeen: null });
    for (const city of p.cities ?? []) {
      const key = `${norm(city)}|${norm(p.country)}`;
      if (!cities.has(key)) cities.set(key, { city, country: p.country, ms: 0, stays: 0, firstSeen: null, lastSeen: null });
    }
  }
  return {
    countries: [...countries.values()].sort((a, b) => a.country.localeCompare(b.country)),
    cities: [...cities.values()].sort((a, b) => b.ms - a.ms || a.city.localeCompare(b.city)),
  };
}

/** "about 3 days" or "5 hours", rounded the way a person would say it. */
export function timeSpent(ms: number): string {
  const hours = Math.round(ms / 3_600_000);
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  const days = Math.round(hours / 24);
  return days < 60 ? `about ${days} days` : `about ${Math.round(days / 30)} months`;
}

/** Cities with logged time, most time first. */
export const topCities = (stats: PlaceStats, n = 5) => stats.cities.filter((c) => c.ms > 0).slice(0, n);

const COUNTRY_ALIASES: Record<string, string> = {
  usa: "united states",
  us: "united states",
  america: "united states",
  "united states of america": "united states",
  uk: "united kingdom",
  england: "united kingdom",
  scotland: "united kingdom",
  wales: "united kingdom",
  "great britain": "united kingdom",
  holland: "the netherlands",
  netherlands: "the netherlands",
  "czech republic": "czechia",
  korea: "south korea",
};
const countryKey = (s: string) => COUNTRY_ALIASES[norm(s)] ?? norm(s);

const countryCodes = new Map(Object.entries(countryNames as Record<string, string>).map(([code, name]) => [countryKey(name), code]));

/** The country's flag emoji, or "" when its name isn't in the phone's country list. */
export function flagOf(country: string): string {
  const code = countryCodes.get(countryKey(country));
  return code ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "";
}

export type CountryGroup = { country: string; flag: string; cities: string[] };

/** Every country, A to Z, with its cities A to Z. */
export function citiesByCountry(stats: PlaceStats): CountryGroup[] {
  return stats.countries.map(({ country }) => ({
    country,
    flag: flagOf(country),
    cities: stats.cities
      .filter((c) => countryKey(c.country) === countryKey(country))
      .map((c) => c.city)
      .sort((a, b) => a.localeCompare(b)),
  }));
}

export type VisitAnswer =
  | { kind: "country"; country: CountryStat }
  | { kind: "city"; city: CityStat }
  | { kind: "country-only"; asked: string; country: CountryStat }
  | { kind: "no"; asked: string };

/** Answers "has Mason been to <q>?" from a city, a country, or "city, country". */
export function hasVisited(stats: PlaceStats, q: string): VisitAnswer | null {
  const [placePart, countryPart] = q.split(",").map((s) => s.trim());
  if (!placePart) return null;
  const findCountry = (s: string) => stats.countries.find((c) => countryKey(c.country) === countryKey(s));
  if (!countryPart) {
    const country = findCountry(placePart);
    if (country) return { kind: "country", country };
  }
  const city = stats.cities.find(
    (c) => norm(c.city) === norm(placePart) && (!countryPart || countryKey(c.country) === countryKey(countryPart)),
  );
  if (city) return { kind: "city", city };
  const country = countryPart ? findCountry(countryPart) : undefined;
  return country ? { kind: "country-only", asked: placePart, country } : { kind: "no", asked: q.trim() };
}

type HistoryRow = { city: string | null; region: string; country: string; private: boolean; updated_at: string };

/** All pings through now_place_history, which already blanks private cities. */
export async function readPings(client: SupabaseClient): Promise<Ping[]> {
  const { data, error } = await client.rpc("now_place_history");
  if (error) throw error;
  return ((data ?? []) as HistoryRow[]).map((r) => ({ city: r.private ? null : r.city, region: r.region, country: r.country, private: r.private, updatedAt: r.updated_at }));
}

const cachedPings = unstable_cache(() => readPings(serviceClient()), ["place-history"], { revalidate: 3600 });

/** Mason's place stats; with no database or a failed read, only the listed past places. */
export async function loadPlaceStats(now = Date.now()): Promise<PlaceStats> {
  const pings = hasDatabase() ? await cachedPings().catch((): Ping[] => []) : [];
  return buildPlaceStats(pings, pastPlaces, now);
}
