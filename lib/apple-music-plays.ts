import type { SupabaseClient } from "@supabase/supabase-js";
import { developerToken, fetchRecentTracks, MusicAuthError, musicKeys, readUserToken, type Track } from "./apple-music";

/** hub_state key holding the song ids Apple listed on the last run, newest first. */
export const LAST_SEEN_KEY = "apple_music_last_seen";

/** Plays above where last run's newest song now sits; with no play times, a song replayed right after itself is missed, never doubled. */
export function newPlays(lastSeen: string[], current: Track[]): Track[] {
  if (lastSeen.length === 0) return current;
  const at = current.findIndex((t) => t.id === lastSeen[0]);
  return at === -1 ? current : current.slice(0, at);
}

export type PlayRow = {
  seen_at: string;
  song_id: string;
  name: string;
  artist: string;
  album: string | null;
  genres: string[];
  artwork: string | null;
  url: string | null;
  duration_ms: number | null;
  before_tracking: boolean;
};

/** Rows for the plays found, one second apart so the newest keeps the latest time and the order survives. */
export function playRows(plays: Track[], now: Date, beforeTracking: boolean): PlayRow[] {
  return plays.map((t, i) => ({
    seen_at: new Date(now.getTime() - i * 1000).toISOString(),
    song_id: t.id,
    name: t.name,
    artist: t.artist,
    album: t.album,
    genres: t.genres,
    artwork: t.artwork,
    url: t.url,
    duration_ms: t.durationMs,
    before_tracking: beforeTracking,
  }));
}

export type MusicJobResult = { ran: boolean; added: number; reason?: string };

/** One hourly run: reads Apple's recent songs and saves the plays not seen before. */
export async function runMusicJob(client: SupabaseClient, now = new Date(), env = process.env, fetchFn: typeof fetch = fetch): Promise<MusicJobResult> {
  const keys = musicKeys(env);
  const user = await readUserToken(client);
  if (!keys || !user) return { ran: false, added: 0, reason: keys ? "not signed in" : "no keys" };
  let current: Track[];
  try {
    current = await fetchRecentTracks(developerToken(keys), user.token, fetchFn, true);
  } catch (err) {
    if (err instanceof MusicAuthError) return { ran: false, added: 0, reason: "sign-in expired" };
    throw err;
  }
  const state = await client.from("hub_state").select("value").eq("key", LAST_SEEN_KEY).maybeSingle();
  if (state.error) throw state.error;
  const lastSeen = Array.isArray(state.data?.value) ? (state.data.value as string[]) : [];
  const plays = newPlays(lastSeen, current);
  if (plays.length > 0) {
    const insert = await client.from("music_plays").insert(playRows(plays, now, lastSeen.length === 0));
    if (insert.error) throw insert.error;
  }
  const save = await client.from("hub_state").upsert({ key: LAST_SEEN_KEY, value: current.map((t) => t.id), updated_at: now.toISOString() });
  if (save.error) throw save.error;
  return { ran: true, added: plays.length };
}
