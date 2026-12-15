const SONG_LINK = "https://api.song.link/v1-alpha.1/links";
const TIMEOUT_MS = 5_000;
// A song's Spotify page doesn't move, so one lookup per song a month keeps well inside song.link's free limit.
const CACHE_S = 30 * 86_400;

/** Spotify search for the song, which works without any lookup. */
export function spotifySearch(name: string, artist: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(`${name} ${artist}`)}`;
}

/** The Spotify page in a song.link answer, if it is really on open.spotify.com. */
export function spotifyFromSongLink(body: { linksByPlatform?: { spotify?: { url?: string } } }): string | null {
  const raw = body.linksByPlatform?.spotify?.url;
  if (!raw || !URL.canParse(raw)) return null;
  const u = new URL(raw);
  return u.protocol === "https:" && u.hostname === "open.spotify.com" ? u.href : null;
}

/** The exact Spotify page for an Apple Music song, falling back to a Spotify search when song.link has no match. */
export async function spotifyLink(track: { name: string; artist: string; url: string | null }, fetchFn: typeof fetch = fetch): Promise<string> {
  const fallback = spotifySearch(track.name, track.artist);
  if (!track.url) return fallback;
  try {
    const res = await fetchFn(`${SONG_LINK}?url=${encodeURIComponent(track.url)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: CACHE_S },
    } as RequestInit);
    if (!res.ok) return fallback;
    return spotifyFromSongLink(await res.json()) ?? fallback;
  } catch {
    return fallback;
  }
}
