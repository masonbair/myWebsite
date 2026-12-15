import { readBattery, type PhoneBattery } from "@/lib/battery";
import { getGithubActivity, type GithubActivity, type Repo } from "@/lib/github";
import { masonTimeZone } from "@/lib/hub/events";
import { getRecentFilms, type Film } from "@/lib/letterboxd";
import { offsetMinutesAt } from "@/lib/hub/schedule";
import { publicPicks, readLatestWeekly, type PublicEvent, type WeeklyRun } from "@/lib/nearby/public";
import { localDate } from "@/lib/ideas/resurface";
import { readPublicTrends, type PublicTrends } from "@/lib/news/public";
import { loadNow, parseNow, type NowData } from "@/lib/now";
import { serviceClient } from "@/lib/supabase/server";
import { getWeather, type Weather } from "@/lib/weather";

/** `sunOffsetMinutes` is Mason's UTC offset; only the number reaches the page, never the zone name. */
export type Board = {
  now: NowData;
  github: GithubActivity | null;
  trends: PublicTrends | null;
  films: Film[];
  /** Events from this week's nearby list, only when it is for the public city Mason is in now. */
  nearby: PublicEvent[];
  /** Weather in Mason's city now; null at a private place or when Open-Meteo doesn't answer. */
  weather: Weather | null;
  /** The phone's battery when it reported in the last 3 hours. */
  battery: PhoneBattery | null;
  sunOffsetMinutes: number | null;
};

type Deps = {
  readNow?: () => Promise<NowData>;
  github?: () => Promise<GithubActivity | null>;
  trends?: () => Promise<PublicTrends | null>;
  films?: () => Promise<Film[]>;
  weekly?: () => Promise<WeeklyRun | null>;
  zone?: () => Promise<string>;
  weather?: (place: NowData["place"]) => Promise<Weather | null>;
  battery?: () => Promise<PhoneBattery | null>;
};

// Promise.resolve().then also catches a source that throws before returning a promise.
const settle = <T,>(source: () => Promise<T>, fallback: T): Promise<T> =>
  Promise.resolve()
    .then(source)
    .catch(() => fallback);

/** Mason's UTC offset in minutes for the time-of-day colors; HUB_TIME_ZONE when the database can't say, else null. */
export async function readSunOffset(zone: () => Promise<string> = () => masonTimeZone(serviceClient())): Promise<number | null> {
  const name = await settle(zone, process.env.HUB_TIME_ZONE || null);
  return name ? offsetMinutesAt(name, new Date()) : null;
}

/** Loads everything the Right Now board shows; a failing source becomes its empty value. */
export async function getBoard(deps: Deps = {}): Promise<Board> {
  const [now, github, trends, films, weekly, zone, battery] = await Promise.all([
    settle(deps.readNow ?? (() => loadNow()), parseNow(null)),
    settle(deps.github ?? (() => getGithubActivity()), null),
    settle(deps.trends ?? (() => readPublicTrends()), null),
    settle(deps.films ?? (() => getRecentFilms()), []),
    settle(deps.weekly ?? (() => readLatestWeekly(serviceClient())), null),
    settle(deps.zone ?? (() => masonTimeZone(serviceClient())), process.env.HUB_TIME_ZONE || null),
    settle(deps.battery ?? (() => readBattery(serviceClient())), null),
  ]);
  // Needs the place, so it starts once the others are in; Open-Meteo answers from the fetch cache most hours.
  const weather = await settle(() => (deps.weather ?? getWeather)(now.place), null);
  const at = new Date();
  const nearby = zone ? publicPicks(weekly, now.place, localDate(at, zone)) : [];
  return { now, github, trends, films, nearby, weather, battery, sunOffsetMinutes: zone ? offsetMinutesAt(zone, at) : null };
}

const FULL = "md:col-span-6 lg:col-span-12";
const PAIR = ["md:col-span-3 lg:col-span-8", "md:col-span-3 lg:col-span-4"];

/** Spans for the tiles below the first screen; they pair wide-then-narrow, and an odd first one takes a whole row. */
export function lowerSpans(keys: string[]): Map<string, string> {
  const odd = keys.length % 2 === 1;
  return new Map(keys.map((k, i) => [k, odd && i === 0 ? FULL : PAIR[(i - (odd ? 1 : 0)) % 2]]));
}

export const MAX_BOARD_TILES = 8;

const THIS_SITE = "masonbair.com";

/** Repos with a live link that is not this site; linking to the page the visitor is already on helps nobody. */
export function liveElsewhere(repos: Repo[]): (Repo & { homepage: string })[] {
  return repos.flatMap((r) => {
    if (!r.homepage || !URL.canParse(r.homepage)) return [];
    const host = new URL(r.homepage).hostname.replace(/^www\./, "");
    return host === THIS_SITE ? [] : [{ ...r, homepage: r.homepage }];
  });
}

const GIVES_WAY_FIRST = ["news", "films"];

/** Which tiles below the first screen to show; the terminal always stays, and news then films give way to keep the cap. */
export function lowerKeys(firstScreen: number, has: { projects: boolean; news: boolean; films: boolean }): string[] {
  let keys: string[] = [...(["projects", "news", "films"] as const).filter((k) => has[k]), "terminal"];
  for (const drop of GIVES_WAY_FIRST) if (firstScreen + keys.length > MAX_BOARD_TILES) keys = keys.filter((k) => k !== drop);
  return keys;
}
