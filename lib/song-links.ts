/** Spotify search for the song; song.link, which gave exact pages, closed its free API in Dec 2026. */
export function spotifySearch(name: string, artist: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(`${name} ${artist}`)}`;
}
