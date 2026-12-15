import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlayRow } from "./apple-music-plays";

const DAY_MS = 86_400_000;
const TOP = 10;
const DAYS_SHOWN = 30;
const RECENT = 40;
const MAX_ROWS = 20_000;

export type SongCount = { id: string; name: string; artist: string; artwork: string | null; url: string | null; plays: number };
export type NameCount = { name: string; plays: number };

export type MusicStats = {
  /** Earliest play counted live; before-tracking rows are older but undated. */
  countingSince: string | null;
  plays: number;
  minutes: number;
  songs: number;
  artists: number;
  topSongs: SongCount[];
  topArtists: (NameCount & { artwork: string | null })[];
  topGenres: NameCount[];
  /** Plays per day for the last 30 days, oldest first, in UTC days. */
  days: { date: string; plays: number }[];
  recent: (Omit<SongCount, "plays"> & { seenAt: string })[];
};

function tally<T>(rows: PlayRow[], key: (r: PlayRow) => string[], make: (r: PlayRow, k: string) => T): (T & { plays: number })[] {
  const counts = new Map<string, { item: T; plays: number }>();
  for (const r of rows) {
    for (const k of key(r)) {
      const hit = counts.get(k);
      if (hit) hit.plays++;
      else counts.set(k, { item: make(r, k), plays: 1 });
    }
  }
  // Ties keep first-seen order, which is newest first since rows come newest first.
  return [...counts.values()].sort((a, b) => b.plays - a.plays).map(({ item, plays }) => ({ ...item, plays }));
}

/** Totals and top lists for /music from saved plays, newest first; pure so it can be tested. */
export function musicStats(rows: PlayRow[], now = new Date()): MusicStats {
  const live = rows.filter((r) => !r.before_tracking);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const perDay = new Map<string, number>();
  for (const r of live) perDay.set(r.seen_at.slice(0, 10), (perDay.get(r.seen_at.slice(0, 10)) ?? 0) + 1);
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => {
    const date = new Date(today - (DAYS_SHOWN - 1 - i) * DAY_MS).toISOString().slice(0, 10);
    return { date, plays: perDay.get(date) ?? 0 };
  });
  const seen = new Set<string>();
  const song = (r: PlayRow) => ({ id: r.song_id, name: r.name, artist: r.artist, artwork: r.artwork, url: r.url });
  return {
    countingSince: live.at(-1)?.seen_at ?? null,
    plays: rows.length,
    minutes: Math.round(rows.reduce((s, r) => s + (r.duration_ms ?? 0), 0) / 60_000),
    songs: new Set(rows.map((r) => r.song_id)).size,
    artists: new Set(rows.map((r) => r.artist)).size,
    topSongs: tally(rows, (r) => [r.song_id], song).slice(0, TOP),
    topArtists: tally(rows, (r) => [r.artist], (r, name) => ({ name, artwork: r.artwork })).slice(0, TOP),
    topGenres: tally(rows, (r) => r.genres, (_, name) => ({ name })).slice(0, TOP),
    days,
    // One cover per song, so an album played on repeat doesn't fill the wall.
    recent: rows
      .filter((r) => !seen.has(r.song_id) && seen.add(r.song_id))
      .slice(0, RECENT)
      .map((r) => ({ ...song(r), seenAt: r.seen_at })),
  };
}

// Supabase returns at most 1,000 rows per request.
const PAGE = 1000;

/** Every saved play, newest first. */
export async function readPlays(client: SupabaseClient): Promise<PlayRow[]> {
  const rows: PlayRow[] = [];
  while (rows.length < MAX_ROWS) {
    const { data, error } = await client
      .from("music_plays")
      .select("seen_at, song_id, name, artist, album, genres, artwork, url, duration_ms, before_tracking")
      .order("seen_at", { ascending: false })
      .order("id", { ascending: false })
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data as PlayRow[]));
    if (data.length < PAGE) break;
  }
  return rows;
}
