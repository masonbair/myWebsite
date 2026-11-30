import "server-only";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { isIPv6 } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";
import { MAX_NAME, MAX_SCORE, RATE_LIMIT, type Entry } from "./leaderboard";

export type EntryError = "bad_name" | "offensive_name" | "bad_score";
export type RequestError = EntryError | "bad_request" | "bad_token";

const TOP = 10;
const MAX_BODY = 1024;
// Control, format (zero-width, right-to-left) and unpaired surrogate characters can disguise or corrupt a name.
const HIDDEN_CHARS = /[\p{Cc}\p{Cf}\p{Cs}]/u;
const TOKEN_TTL_MS = 6 * 60 * 60_000;
// CatGame respawns 500-1400 ms after a catch, but pause then resume respawns after 350 ms, so at most one catch per 350 ms.
const MIN_CATCH_GAP_MS = 350;
// Covers the trip from the click that starts the game to the server stamping the start time.
const START_SLACK_MS = 2000;

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

/** Checks and tidies a posted score; extra fields are dropped. */
export function validateEntry(raw: unknown): { ok: true; entry: Entry } | { ok: false; error: EntryError } {
  const { name, score } = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  if (typeof name !== "string" || HIDDEN_CHARS.test(name)) return { ok: false, error: "bad_name" };
  const clean = name.trim().replace(/\s+/g, " ");
  // Count code points, like Postgres char_length, not UTF-16 units.
  const length = [...clean].length;
  if (length < 1 || length > MAX_NAME) return { ok: false, error: "bad_name" };
  if (typeof score !== "number" || !Number.isInteger(score) || score < 1 || score > MAX_SCORE) {
    return { ok: false, error: "bad_score" };
  }
  if (matcher.hasMatch(clean)) return { ok: false, error: "offensive_name" };
  return { ok: true, entry: { name: clean, score } };
}

/** Highest score a human could reach in `elapsedMs` of play. */
export function maxPlausibleScore(elapsedMs: number): number {
  return Math.floor((elapsedMs + START_SLACK_MS) / MIN_CATCH_GAP_MS);
}

export type GameStart = { session: string; start: number };

const tokenKey = (salt: string) => createHash("sha256").update(`leaderboard-token:${salt}`).digest();
const sign = (payload: string, salt: string) => createHmac("sha256", tokenKey(salt)).update(payload).digest("base64url");

/** Signed `payload.signature` token holding a session id and its start time. */
export function issueToken(game: GameStart, salt: string): string {
  const payload = Buffer.from(JSON.stringify({ s: game.session, t: game.start })).toString("base64url");
  return `${payload}.${sign(payload, salt)}`;
}

/** The game start inside a token, or null when it is malformed or not signed with this salt. */
export function readToken(token: unknown, salt: string): GameStart | null {
  if (typeof token !== "string") return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, salt));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const { s, t } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { s?: unknown; t?: unknown };
    return typeof s === "string" && typeof t === "number" ? { session: s, start: t } : null;
  } catch {
    return null;
  }
}

/** Salted sha256 hex of an IP, so raw IPs are never stored. */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

// One home or phone usually owns a whole IPv6 /64, so rate limiting single addresses is easy to dodge.
function ipv6Prefix(ip: string): string {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

/** Rate limit key: the first `x-forwarded-for` entry (Vercel sets it), IPv6 grouped by /64, or "unknown". */
export function clientIp(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return isIPv6(ip) ? ipv6Prefix(ip) : ip;
}

export type LeaderboardStore = {
  top(limit: number): Promise<{ name: string; score: number }[]>;
  countSince(ipHash: string, since: Date): Promise<number>;
  /** The score already saved for a session, or null when there is none. */
  sessionScore(session: string): Promise<number | null>;
  /** Updates the row with the same session, or adds a new row. */
  save(row: Entry & { session: string; ip_hash: string }): Promise<void>;
};

type Deps = { store: LeaderboardStore | null; salt: string | undefined; now?: () => Date };

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

async function readBody(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length")) > MAX_BODY) throw new Error("too_big");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Error("too_big");
  return JSON.parse(text);
}

/** GET, POST and game-start handlers over any store; the route files pass the Supabase one. */
export function createLeaderboardHandlers({ store, salt, now = () => new Date() }: Deps) {
  return {
    /** Starts a game: the client sends this token back with every save. */
    async start(): Promise<Response> {
      if (!store || !salt) return json({ error: "unavailable" }, 503);
      return json({ token: issueToken({ session: randomUUID(), start: now().getTime() }, salt) }, 201);
    },

    async GET(): Promise<Response> {
      if (!store || !salt) return json({ error: "unavailable" }, 503);
      try {
        return json({ entries: await store.top(TOP) });
      } catch (err) {
        console.error("leaderboard GET failed", err);
        return json({ error: "server_error" }, 500);
      }
    },

    async POST(req: Request): Promise<Response> {
      if (!store || !salt) return json({ error: "unavailable" }, 503);
      let body: unknown;
      try {
        body = await readBody(req);
      } catch {
        return json({ error: "bad_request" satisfies RequestError }, 400);
      }
      const result = validateEntry(body);
      if (!result.ok) return json({ error: result.error }, 400);
      const game = readToken((body as { token?: unknown }).token, salt);
      const elapsed = game ? now().getTime() - game.start : -1;
      if (!game || elapsed < 0 || elapsed > TOKEN_TTL_MS) return json({ error: "bad_token" satisfies RequestError }, 400);
      if (result.entry.score > maxPlausibleScore(elapsed)) return json({ error: "bad_score" satisfies EntryError }, 400);
      const ipHash = hashIp(clientIp(req), salt);
      try {
        // Check then insert is not atomic, so a burst can slip a few extra rows past the limit; fine at this scale.
        const since = new Date(now().getTime() - RATE_LIMIT.windowMinutes * 60_000);
        if ((await store.countSince(ipHash, since)) >= RATE_LIMIT.max) return json({ error: "rate_limited" }, 429);
        const saved = await store.sessionScore(game.session);
        if (saved !== null && result.entry.score < saved) return json({ error: "bad_score" satisfies EntryError }, 400);
        await store.save({ ...result.entry, session: game.session, ip_hash: ipHash });
        return json({ entries: await store.top(TOP) }, 201);
      } catch (err) {
        console.error("leaderboard POST failed", err);
        return json({ error: "server_error" }, 500);
      }
    },
  };
}

/** Supabase-backed store from env, or null when env is missing. Uses the service role key: server only. */
export function supabaseStore(): LeaderboardStore | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async top(limit) {
      const { data, error } = await db
        .from("leaderboard")
        .select("name, score")
        .order("score", { ascending: false })
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw error;
      return data;
    },
    async countSince(ipHash, since) {
      const { count, error } = await db
        .from("leaderboard")
        .select("id", { count: "exact", head: true })
        .eq("ip_hash", ipHash)
        .gte("created_at", since.toISOString());
      if (error) throw error;
      return count ?? 0;
    },
    async sessionScore(session) {
      const { data, error } = await db.from("leaderboard").select("score").eq("session", session).maybeSingle();
      if (error) throw error;
      return data?.score ?? null;
    },
    async save(row) {
      const updated = await db.from("leaderboard").update({ name: row.name, score: row.score }).eq("session", row.session).select("id");
      if (updated.error) throw updated.error;
      if (updated.data.length > 0) return;
      const { error } = await db.from("leaderboard").insert(row);
      if (error) throw error;
    },
  };
}
