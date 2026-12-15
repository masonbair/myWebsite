import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { developerToken, fetchRecentTracks, MusicAuthError, musicKeys, parseTracks } from "@/lib/apple-music";
import { newPlays, playRows, type PlayRow } from "@/lib/apple-music-plays";
import { musicStats } from "@/lib/music-stats";
import { spotifyLink } from "@/lib/song-links";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

describe("musicKeys", () => {
  it("needs all three settings and restores line breaks pasted as \\n", () => {
    expect(musicKeys({ APPLE_MUSIC_TEAM_ID: "T" })).toBeNull();
    const keys = musicKeys({ APPLE_MUSIC_TEAM_ID: " TEAM ", APPLE_MUSIC_KEY_ID: "KEY", APPLE_MUSIC_PRIVATE_KEY: pem.replace(/\n/g, "\\n") })!;
    expect(keys.teamId).toBe("TEAM");
    expect(keys.privateKey).toBe(pem.trim());
  });
});

describe("developerToken", () => {
  it("is an ES256 token Apple can check with the key's public half", () => {
    const token = developerToken({ teamId: "TEAM", keyId: "KEY", privateKey: pem }, new Date("2026-12-15T00:00:00Z"));
    const [h, p, sig] = token.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY" });
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(payload).toMatchObject({ iss: "TEAM", iat: 1797292800 });
    expect(payload.exp - payload.iat).toBe(30 * 86_400);
    expect(verify("sha256", Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"))).toBe(true);
  });
});

const song = {
  id: "1146195719",
  attributes: {
    genreNames: ["R&B/Soul", "Music"],
    durationInMillis: 184_000,
    name: "Pink + White",
    artistName: "Frank Ocean",
    albumName: "Blonde",
    artwork: { url: "https://is1-ssl.mzstatic.com/image/thumb/x/{w}x{h}bb.jpg" },
    url: "https://music.apple.com/us/album/pink-white/1146195596?i=1146195719",
  },
};

describe("parseTracks", () => {
  it("reads each song with its cover sized and the catch-all genre dropped", () => {
    expect(parseTracks({ data: [song, { id: "2", attributes: { name: "Older", artistName: "X" } }] })[0]).toEqual({
      id: "1146195719",
      name: "Pink + White",
      genres: ["R&B/Soul"],
      durationMs: 184_000,
      artist: "Frank Ocean",
      album: "Blonde",
      artwork: "https://is1-ssl.mzstatic.com/image/thumb/x/300x300bb.jpg",
      url: "https://music.apple.com/us/album/pink-white/1146195596?i=1146195719",
    });
  });

  it("drops links that are not Apple's and skips entries with no name", () => {
    const odd = { id: "9", attributes: { ...song.attributes, artwork: { url: "https://evil.example/{w}x{h}.jpg" }, url: "http://music.apple.com/x" } };
    const tracks = parseTracks({ data: [{ id: "0", attributes: {} }, odd] });
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({ name: "Pink + White", artwork: null, url: null });
    expect(parseTracks({})).toEqual([]);
  });
});

describe("fetchRecentTracks", () => {
  it("sends both tokens and flags a rejected sign-in", async () => {
    let headers: Headers | undefined;
    const [ok] = await fetchRecentTracks("dev", "user", async (_url, init) => {
      headers = new Headers(init?.headers);
      return Response.json({ data: [song] });
    });
    expect(ok.name).toBe("Pink + White");
    expect(headers?.get("authorization")).toBe("Bearer dev");
    expect(headers?.get("music-user-token")).toBe("user");
    await expect(fetchRecentTracks("dev", "user", async () => new Response("", { status: 403 }))).rejects.toBeInstanceOf(MusicAuthError);
  });

  it("reads the second page for the whole history, and keeps the first if that page fails", async () => {
    const page = (n: number, from: number) => ({ data: Array.from({ length: n }, (_, i) => ({ ...song, id: String(from + i) })) });
    const urls: string[] = [];
    const all = await fetchRecentTracks("d", "u", async (url) => {
      urls.push(String(url));
      return Response.json(String(url).includes("offset=30") ? page(20, 30) : page(30, 0));
    }, true);
    expect(all).toHaveLength(50);
    expect(urls[1]).toContain("limit=20&offset=30");
    const firstOnly = await fetchRecentTracks("d", "u", async (url) => (String(url).includes("offset=30") ? new Response("", { status: 500 }) : Response.json(page(30, 0))), true);
    expect(firstOnly).toHaveLength(30);
  });
});

const t = (id: string) => ({ id, name: `Song ${id}`, artist: "A", album: null, genres: [], durationMs: null, artwork: null, url: null });

describe("newPlays", () => {
  it("takes the songs above where last run's newest one now sits", () => {
    expect(newPlays(["a", "b", "c"], ["x", "y", "a", "b", "c"].map(t)).map((p) => p.id)).toEqual(["x", "y"]);
    expect(newPlays(["a", "b"], ["a", "b"].map(t))).toEqual([]);
  });

  it("counts a replayed older song once, whether Apple moves it up or lists it twice", () => {
    expect(newPlays(["a", "b", "c"], ["b", "a", "c"].map(t)).map((p) => p.id)).toEqual(["b"]);
    expect(newPlays(["a", "b", "c"], ["b", "a", "b", "c"].map(t)).map((p) => p.id)).toEqual(["b"]);
  });

  it("takes everything on the first run, or when more than the whole history played since", () => {
    expect(newPlays([], ["a", "b"].map(t))).toHaveLength(2);
    expect(newPlays(["gone"], ["a", "b"].map(t))).toHaveLength(2);
  });
});

describe("playRows", () => {
  it("dates plays a second apart, newest latest", () => {
    const rows = playRows(["a", "b"].map(t), new Date("2026-12-15T16:07:00Z"), true);
    expect(rows.map((r) => r.seen_at)).toEqual(["2026-12-15T16:07:00.000Z", "2026-12-15T16:06:59.000Z"]);
    expect(rows[0]).toMatchObject({ song_id: "a", before_tracking: true });
  });
});

describe("musicStats", () => {
  const row = (id: string, seen: string, extra: Partial<PlayRow> = {}): PlayRow => ({
    seen_at: seen,
    song_id: id,
    name: `Song ${id}`,
    artist: id === "c" ? "Other" : "Claud",
    album: null,
    genres: id === "c" ? ["Pop"] : ["Alternative", "Pop"],
    artwork: null,
    url: null,
    duration_ms: 180_000,
    before_tracking: false,
    ...extra,
  });

  it("counts plays, top songs, artists and genres, and plays per day", () => {
    const rows = [
      row("a", "2026-12-15T16:07:00Z"),
      row("b", "2026-12-15T16:06:59Z"),
      row("a", "2026-12-14T09:07:00Z"),
      row("c", "2026-12-14T09:06:59Z", { before_tracking: true }),
    ];
    const s = musicStats(rows, new Date("2026-12-15T18:00:00Z"));
    expect(s).toMatchObject({ plays: 4, minutes: 12, songs: 3, artists: 2, countingSince: "2026-12-14T09:07:00Z" });
    expect(s.topSongs[0]).toMatchObject({ id: "a", plays: 2 });
    expect(s.topArtists.map((a) => [a.name, a.plays])).toEqual([["Claud", 3], ["Other", 1]]);
    expect(s.topGenres.map((g) => [g.name, g.plays])).toEqual([["Pop", 4], ["Alternative", 3]]);
    expect(s.days).toHaveLength(30);
    expect(s.days.at(-1)).toEqual({ date: "2026-12-15", plays: 2 });
    expect(s.days.at(-2)).toEqual({ date: "2026-12-14", plays: 1 });
    expect(s.recent[0]).toMatchObject({ id: "a", seenAt: "2026-12-15T16:07:00Z" });
  });

  it("has no counting date before the first live play", () => {
    expect(musicStats([row("a", "2026-12-15T16:07:00Z", { before_tracking: true })]).countingSince).toBeNull();
  });
});

describe("spotifyLink", () => {
  const song = { name: "Pink + White", artist: "Frank Ocean", url: "https://music.apple.com/us/album/x/1?i=2" };

  it("uses song.link's exact Spotify page", async () => {
    let asked = "";
    const link = await spotifyLink(song, async (url) => {
      asked = String(url);
      return Response.json({ linksByPlatform: { spotify: { url: "https://open.spotify.com/track/3xKsf9qdS1CyvXSMEid6g8" } } });
    });
    expect(link).toBe("https://open.spotify.com/track/3xKsf9qdS1CyvXSMEid6g8");
    expect(asked).toContain(encodeURIComponent(song.url));
  });

  it("falls back to a Spotify search when there is no match, a bad host, or an error", async () => {
    const search = "https://open.spotify.com/search/Pink%20%2B%20White%20Frank%20Ocean";
    expect(await spotifyLink(song, async () => Response.json({ linksByPlatform: {} }))).toBe(search);
    expect(await spotifyLink(song, async () => Response.json({ linksByPlatform: { spotify: { url: "https://evil.example/x" } } }))).toBe(search);
    expect(await spotifyLink(song, async () => new Response("", { status: 429 }))).toBe(search);
    expect(await spotifyLink(song, async () => Promise.reject(new Error("down")))).toBe(search);
    expect(await spotifyLink({ ...song, url: null })).toBe(search);
  });
});
