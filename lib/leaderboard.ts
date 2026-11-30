// Client-safe: no secrets here. Server validation and storage live in leaderboard-server.ts.
export type Entry = { name: string; score: number };
/** A score plus the server-signed start token of the game it came from, so later saves update it. */
export type TokenEntry = Entry & { token: string };
export type ScoreEntry = Entry & { date: string; session?: string };

// Same key and shape as the old static site, so visitors keep their scores.
export const LEADERBOARD_KEY = "catGameLeaderboard";
export const MAX_NAME = 20;
export const MAX_SCORE = 1000;
export const RATE_LIMIT = { max: 5, windowMinutes: 10 };
const MAX_ENTRIES = 50;

const isEntry = (e: unknown): e is ScoreEntry =>
  typeof e === "object" &&
  e !== null &&
  typeof (e as ScoreEntry).name === "string" &&
  typeof (e as ScoreEntry).score === "number" &&
  typeof (e as ScoreEntry).date === "string";

/** Saved scores, best first; empty when storage is blocked or corrupt. */
export function loadScores(): ScoreEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LEADERBOARD_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isEntry).sort((a, b) => b.score - a.score) : [];
  } catch {
    return [];
  }
}

/** Adds a score, replacing any earlier one from the same session, and returns the entry plus the new list even when it could not be stored. */
export function saveScore(name: string, score: number, session?: string): { entry: ScoreEntry; list: ScoreEntry[] } {
  const entry: ScoreEntry = { name: [...name.trim()].slice(0, MAX_NAME).join(""), score, date: new Date().toISOString(), ...(session && { session }) };
  const others = loadScores().filter((e) => !session || e.session !== session);
  const list = [...others, entry].sort((a, b) => b.score - a.score).slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(list));
  } catch {}
  return { entry, list };
}

const isShared = (e: unknown): e is Entry =>
  typeof e === "object" && e !== null && typeof (e as Entry).name === "string" && typeof (e as Entry).score === "number";

async function readEntries(res: Response): Promise<Entry[] | null> {
  const body: unknown = await res.json().catch(() => null);
  const entries = (body as { entries?: unknown } | null)?.entries;
  return Array.isArray(entries) ? entries.filter(isShared) : null;
}

/** The shared top scores, or null when the leaderboard can't be reached. */
export async function fetchSharedScores(signal?: AbortSignal): Promise<Entry[] | null> {
  try {
    const res = await fetch("/api/leaderboard", { signal, cache: "no-store" });
    return res.ok ? await readEntries(res) : null;
  } catch {
    return null;
  }
}

export type SubmitResult =
  | { kind: "saved"; entries: Entry[] }
  | { kind: "rejected"; message: string }
  | { kind: "offline" };

const REJECTED: Record<string, string> = {
  bad_name: "Names need 1 to 20 characters.",
  offensive_name: "That name is not allowed. Try another one.",
  bad_score: "That score cannot be saved.",
  rate_limited: "Too many scores from you. Try again in a few minutes.",
};

/** Asks the server to start a game; the token, or null when the shared board can't be reached. */
export async function startSharedGame(): Promise<string | null> {
  try {
    const res = await fetch("/api/leaderboard/start", { method: "POST", cache: "no-store" });
    const token = res.ok ? ((await res.json()) as { token?: unknown }).token : null;
    return typeof token === "string" ? token : null;
  } catch {
    return null;
  }
}

/** Posts a score to the shared board; "offline" means the caller should save locally. */
export async function submitSharedScore(entry: TokenEntry): Promise<SubmitResult> {
  try {
    const res = await fetch("/api/leaderboard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(entry),
    });
    if (res.status === 400 || res.status === 429) {
      const error = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
      return { kind: "rejected", message: REJECTED[error] ?? REJECTED.bad_score };
    }
    const entries = res.ok ? await readEntries(res) : null;
    return entries ? { kind: "saved", entries } : { kind: "offline" };
  } catch {
    return { kind: "offline" };
  }
}
