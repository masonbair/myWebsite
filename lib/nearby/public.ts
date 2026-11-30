import type { SupabaseClient } from "@supabase/supabase-js";
import type { Place } from "@/lib/now";
import { daysBetween, shortDay } from "./dates";
import { parseEvents, type Event } from "./event";

/** What the public board may show of an event: its name, its own link and a weekday, nothing about where. */
export type PublicEvent = { title: string; url: string; day: string };
export type WeeklyRun = { area: string; private: boolean; localDate: string; picked: Event[] };

export const PUBLIC_LIMIT = 3;
// A Sunday list is about that week; past it, the board shows nothing rather than stale events.
const MAX_AGE_DAYS = 7;
const MAX_TITLE = 70;

/** Up to three upcoming events from the newest weekly list, only when it was searched in the public city Mason is in now. */
export function publicPicks(run: WeeklyRun | null, place: Place | null, today: string): PublicEvent[] {
  // A private place has no public city, and a list from another city would hint at where he was.
  if (!run || run.private || !place || place.private || !place.city || run.area !== place.city) return [];
  const age = daysBetween(run.localDate, today);
  if (age < 0 || age > MAX_AGE_DAYS) return [];
  return run.picked
    .filter((e) => e.date >= today && e.url.startsWith("https://"))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, PUBLIC_LIMIT)
    .map((e) => ({
      title: e.title.length > MAX_TITLE ? `${e.title.slice(0, MAX_TITLE - 1)}…` : e.title,
      url: e.url,
      day: shortDay(e.date).split(",")[0],
    }));
}

/** The newest weekly run, read with the service role; null when there is none. */
export async function readLatestWeekly(client: SupabaseClient): Promise<WeeklyRun | null> {
  const { data, error } = await client
    .from("nearby_runs")
    .select("area, private, local_date, picked")
    .eq("kind", "weekly")
    .order("ran_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? { area: data.area, private: data.private, localDate: data.local_date, picked: parseEvents(data.picked) } : null;
}
