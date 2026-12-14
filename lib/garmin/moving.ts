import { firstZipEntry, readFitRecords, routeShape, type RouteShape } from "./fit";

const BASE = "https://personal.connectapi.garmin.com";
const TIMEOUT_MS = 15_000;
// The step endpoint is only known to work for 28-day windows, so a year is fetched in chunks.
const STEP_CHUNK_DAYS = 28;
const DAY_MS = 86_400_000;

export type DayActivity = { type: "run" | "walk"; km: number };
export type StepDay = { date: string; steps: number; goal: number };
export type LastRun = { date: string; place: string; km: number; minutes: number; route: RouteShape | null };

export type Moving = {
  year: number;
  days: StepDay[];
  activities: Record<string, DayActivity[]>;
  totalSteps: number;
  goalDays: number;
  best: StepDay;
  runs: number;
  runKm: number;
  walks: number;
  places: number;
  lastRun: LastRun | null;
};

type Activity = {
  activityId: number;
  activityName?: string;
  startTimeLocal: string;
  activityType?: { typeKey?: string };
  distance?: number;
  duration?: number;
};

export type GarminFetch = (path: string) => Promise<Response>;

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Garmin names activities "<place> Running"; the place is what shows on the page. */
export function placeOf(name = ""): string {
  return name.replace(/\s+(Trail Running|Running|Walking|Hiking)$/i, "").trim() || "somewhere";
}

function kind(typeKey = ""): DayActivity["type"] | null {
  if (/run/.test(typeKey)) return "run";
  if (/walk|hik/.test(typeKey)) return "walk";
  return null;
}

/** Exchanges the personal API key for a bearer token (valid 24 hours) and returns a fetch that uses it. */
export async function garminFetch(apiKey: string, fetchFn: typeof fetch = fetch): Promise<GarminFetch> {
  const res = await fetchFn(`${BASE}/personalapitoken-service/personal-api/personal-api-key/token`, {
    method: "POST",
    headers: { Authorization: `ApiKey ${apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`garmin token ${res.status}`);
  const token = (await res.text()).trim();
  return (path) => fetchFn(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

async function json<T>(get: GarminFetch, path: string): Promise<T> {
  const res = await get(path);
  if (!res.ok) throw new Error(`garmin ${path.split("?")[0]} ${res.status}`);
  return (await res.json()) as T;
}

/** Builds the /moving page's numbers from raw step days and activities; pure so it can be tested. */
export function summarize(year: number, days: StepDay[], list: Activity[], lastRoute: RouteShape | null): Moving | null {
  if (days.length === 0) return null;
  const activities: Record<string, DayActivity[]> = {};
  let runs = 0, runKm = 0, walks = 0;
  const places = new Set<string>();
  for (const a of list) {
    const type = kind(a.activityType?.typeKey);
    if (!type) continue;
    const km = Math.round((a.distance ?? 0) / 10) / 100;
    (activities[a.startTimeLocal.slice(0, 10)] ??= []).push({ type, km });
    places.add(placeOf(a.activityName));
    if (type === "run") {
      runs++;
      runKm += km;
    } else walks++;
  }
  const latestRun = list.find((a) => kind(a.activityType?.typeKey) === "run");
  return {
    year,
    days,
    activities,
    totalSteps: days.reduce((s, d) => s + d.steps, 0),
    goalDays: days.filter((d) => d.steps >= d.goal).length,
    best: days.reduce((b, d) => (d.steps > b.steps ? d : b)),
    runs,
    runKm: Math.round(runKm * 10) / 10,
    walks,
    places: places.size,
    lastRun: latestRun
      ? {
          date: latestRun.startTimeLocal.slice(0, 10),
          place: placeOf(latestRun.activityName),
          km: Math.round((latestRun.distance ?? 0) / 10) / 100,
          minutes: Math.round((latestRun.duration ?? 0) / 60),
          route: lastRoute,
        }
      : null,
  };
}

/** This year's steps, runs and walks from Garmin's Personal API, plus the latest run's route outline. */
export async function loadMoving(get: GarminFetch, now = new Date()): Promise<Moving | null> {
  const year = now.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  // One day past today in UTC, so a day that has already started further east is not cut off.
  const end = now.getTime() + DAY_MS;
  const windows: [string, string][] = [];
  for (let from = start; from <= end; from += STEP_CHUNK_DAYS * DAY_MS) {
    windows.push([isoDay(new Date(from)), isoDay(new Date(Math.min(from + (STEP_CHUNK_DAYS - 1) * DAY_MS, end)))]);
  }
  const [chunks, list] = await Promise.all([
    Promise.all(windows.map(([a, b]) => json<{ calendarDate: string; totalSteps: number | null; stepGoal: number | null }[]>(get, `/usersummary-service/stats/steps/daily/${a}/${b}`))),
    json<Activity[]>(get, `/activitylist-service/activities/search/activities?start=0&limit=300&startDate=${isoDay(new Date(start))}&endDate=${isoDay(new Date(end))}`),
  ]);
  const days = chunks
    .flat()
    .filter((d) => d.totalSteps != null && d.calendarDate.startsWith(String(year)))
    .map((d) => ({ date: d.calendarDate, steps: d.totalSteps!, goal: d.stepGoal ?? 0 }));

  const latestRun = list.find((a) => kind(a.activityType?.typeKey) === "run");
  let route: RouteShape | null = null;
  if (latestRun) {
    try {
      const res = await get(`/download-service/files/activity/${latestRun.activityId}`);
      if (!res.ok) throw new Error(`garmin download ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      const fit = bytes[0] === 0x50 && bytes[1] === 0x4b ? firstZipEntry(bytes) : bytes;
      route = routeShape(readFitRecords(fit));
    } catch (err) {
      console.error("garmin route failed", err);
    }
  }
  return summarize(year, days, list, route);
}
