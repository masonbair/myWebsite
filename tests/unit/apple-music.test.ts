import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { developerToken, fetchLastTrack, firstTrack, MusicAuthError, musicKeys } from "@/lib/apple-music";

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
  attributes: {
    name: "Pink + White",
    artistName: "Frank Ocean",
    albumName: "Blonde",
    artwork: { url: "https://is1-ssl.mzstatic.com/image/thumb/x/{w}x{h}bb.jpg" },
    url: "https://music.apple.com/us/album/pink-white/1146195596?i=1146195719",
  },
};

describe("firstTrack", () => {
  it("takes the newest song and sizes its cover", () => {
    expect(firstTrack({ data: [song, { attributes: { name: "Older", artistName: "X" } }] })).toEqual({
      name: "Pink + White",
      artist: "Frank Ocean",
      album: "Blonde",
      artwork: "https://is1-ssl.mzstatic.com/image/thumb/x/300x300bb.jpg",
      url: "https://music.apple.com/us/album/pink-white/1146195596?i=1146195719",
    });
  });

  it("drops links that are not Apple's and skips entries with no name", () => {
    const odd = { attributes: { ...song.attributes, artwork: { url: "https://evil.example/{w}x{h}.jpg" }, url: "http://music.apple.com/x" } };
    expect(firstTrack({ data: [{ attributes: {} }, odd] })).toMatchObject({ name: "Pink + White", artwork: null, url: null });
    expect(firstTrack({})).toBeNull();
  });
});

describe("fetchLastTrack", () => {
  it("sends both tokens and flags a rejected sign-in", async () => {
    let headers: Headers | undefined;
    const ok = await fetchLastTrack("dev", "user", async (_url, init) => {
      headers = new Headers(init?.headers);
      return Response.json({ data: [song] });
    });
    expect(ok?.name).toBe("Pink + White");
    expect(headers?.get("authorization")).toBe("Bearer dev");
    expect(headers?.get("music-user-token")).toBe("user");
    await expect(fetchLastTrack("dev", "user", async () => new Response("", { status: 403 }))).rejects.toBeInstanceOf(MusicAuthError);
  });
});
