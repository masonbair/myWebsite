import { createPrivateKey, sign } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const API = "https://api.music.apple.com/v1";
const TIMEOUT_MS = 10_000;
const TOKEN_DAYS = 30;
/** hub_state key for Mason's Music User Token; hub backups leave it out. */
export const USER_TOKEN_KEY = "apple_music_user_token";
const ARTWORK_PX = 300;

export type Track = { name: string; artist: string; album: string | null; artwork: string | null; url: string | null };
export type MusicKeys = { teamId: string; keyId: string; privateKey: string };
export type SavedUserToken = { token: string; savedAt: string };

/** Team ID, key ID and .p8 key from the environment, or null when any is missing. */
export function musicKeys(env: Record<string, string | undefined> = process.env): MusicKeys | null {
  const { APPLE_MUSIC_TEAM_ID: teamId, APPLE_MUSIC_KEY_ID: keyId, APPLE_MUSIC_PRIVATE_KEY: key } = env;
  if (!teamId || !keyId || !key) return null;
  // Pasted on one line, the key's line breaks arrive as literal "\n".
  return { teamId: teamId.trim(), keyId: keyId.trim(), privateKey: key.replace(/\\n/g, "\n").trim() };
}

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** The signed developer token Apple Music asks every request for (ES256 JSON web token). */
export function developerToken(keys: MusicKeys, now = new Date()): string {
  const iat = Math.floor(now.getTime() / 1000);
  const input = `${b64({ alg: "ES256", kid: keys.keyId })}.${b64({ iss: keys.teamId, iat, exp: iat + TOKEN_DAYS * 86_400 })}`;
  const sig = sign("sha256", Buffer.from(input), { key: createPrivateKey(keys.privateKey), dsaEncoding: "ieee-p1363" });
  return `${input}.${sig.toString("base64url")}`;
}

type Resource = {
  attributes?: {
    name?: string;
    artistName?: string;
    albumName?: string;
    artwork?: { url?: string };
    url?: string;
  };
};

// Only Apple's own hosts reach the page.
function appleUrl(raw: string | undefined, hostEnd: string): string | null {
  if (!raw || !URL.canParse(raw)) return null;
  const u = new URL(raw);
  return u.protocol === "https:" && (u.hostname === hostEnd || u.hostname.endsWith(`.${hostEnd}`)) ? u.href : null;
}

/** The first playable track in an Apple Music "recently played tracks" response. */
export function firstTrack(body: { data?: Resource[] }): Track | null {
  for (const item of body.data ?? []) {
    const a = item.attributes;
    if (!a?.name || !a.artistName) continue;
    const art = a.artwork?.url?.replace("{w}", String(ARTWORK_PX)).replace("{h}", String(ARTWORK_PX));
    return {
      name: a.name,
      artist: a.artistName,
      album: a.albumName ?? null,
      artwork: appleUrl(art, "mzstatic.com"),
      url: appleUrl(a.url, "music.apple.com"),
    };
  }
  return null;
}

export class MusicAuthError extends Error {}

/** Mason's most recently played track; throws MusicAuthError when Apple rejects either token. */
export async function fetchLastTrack(devToken: string, userToken: string, fetchFn: typeof fetch = fetch): Promise<Track | null> {
  const res = await fetchFn(`${API}/me/recent/played/tracks?limit=5`, {
    headers: { Authorization: `Bearer ${devToken}`, "Music-User-Token": userToken },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401 || res.status === 403) throw new MusicAuthError(`apple music ${res.status}`);
  if (!res.ok) throw new Error(`apple music ${res.status}`);
  return firstTrack(await res.json());
}

export async function readUserToken(client: SupabaseClient): Promise<SavedUserToken | null> {
  const { data, error } = await client.from("hub_state").select("value").eq("key", USER_TOKEN_KEY).maybeSingle();
  if (error) throw error;
  const v = data?.value as Partial<SavedUserToken> | undefined;
  return v?.token && v.savedAt ? { token: v.token, savedAt: v.savedAt } : null;
}

export async function saveUserToken(client: SupabaseClient, token: string, now = new Date()): Promise<void> {
  const value: SavedUserToken = { token, savedAt: now.toISOString() };
  const { error } = await client.from("hub_state").upsert({ key: USER_TOKEN_KEY, value, updated_at: value.savedAt });
  if (error) throw error;
}

export type MusicStatus =
  | { state: "no-keys" }
  | { state: "not-connected" }
  | { state: "expired"; savedAt: string }
  | { state: "error"; savedAt: string }
  | { state: "ok"; savedAt: string; track: Track | null };

/** Where the Apple Music link stands, for the hub and the public card. */
export async function musicStatus(client: SupabaseClient, env = process.env, fetchFn: typeof fetch = fetch): Promise<MusicStatus> {
  const keys = musicKeys(env);
  if (!keys) return { state: "no-keys" };
  const saved = await readUserToken(client);
  if (!saved) return { state: "not-connected" };
  try {
    return { state: "ok", savedAt: saved.savedAt, track: await fetchLastTrack(developerToken(keys), saved.token, fetchFn) };
  } catch (err) {
    console.error("apple music failed", err);
    return { state: err instanceof MusicAuthError ? "expired" : "error", savedAt: saved.savedAt };
  }
}
