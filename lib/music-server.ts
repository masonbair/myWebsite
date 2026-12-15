import "server-only";
import { readFile } from "node:fs/promises";
import { musicStatus } from "./apple-music";
import { musicStats, readPlays, type MusicStats } from "./music-stats";
import { spotifySearch } from "./song-links";
import { serviceClient } from "./supabase/server";

export type HeroSong = { name: string; artist: string; artwork: string | null; appleUrl: string | null; spotifyUrl: string };
export type MusicPage = { song: HeroSong; stats: MusicStats };

/** The /music page's data, or null when nothing is saved yet or the database did not answer. MUSIC_FIXTURE (a MusicPage JSON file) stands in outside production. */
export async function getMusicPage(): Promise<MusicPage | null> {
  const fixture = process.env.NODE_ENV === "production" ? undefined : process.env.MUSIC_FIXTURE;
  if (fixture) return JSON.parse(await readFile(fixture, "utf8")) as MusicPage;
  const client = serviceClient();
  const [rows, status] = await Promise.all([
    readPlays(client).catch((err) => {
      console.error("music plays failed", err);
      return [];
    }),
    musicStatus(client).catch(() => null),
  ]);
  if (rows.length === 0) return null;
  const stats = musicStats(rows);
  // The saved plays can be up to an hour behind; Apple's own list is the fresher last song.
  const song = (status?.state === "ok" ? status.track : null) ?? stats.recent[0];
  return {
    stats,
    song: { name: song.name, artist: song.artist, artwork: song.artwork, appleUrl: song.url, spotifyUrl: spotifySearch(song.name, song.artist) },
  };
}
