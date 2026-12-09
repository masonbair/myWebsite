import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { ClaudeUsage, ModelId } from "@/lib/ai/claude";
import { notify } from "@/lib/hub/notify";
import { localParts } from "./dates";
import type { Event } from "./event";
import { pingBody, pingTitle } from "./format";
import type { Page } from "@/lib/news/shared-fetch";
import { accountsKey, findAccounts, needsRefresh, parseSaved } from "./accounts";
import type { Kind, OnCharge, SearchPlace } from "./search";
import { DEFAULT_SOURCES, gather, type Source } from "./sources";
import { capPicks, DAILY_MAX, DAILY_PER_TOPIC, eventKey, markSent, pickDaily, pickWeekly, WEEKLY_PER_TOPIC, type Seen } from "./select";
import { parseTopics, TOPICS_KEY } from "./topics";

export const NEARBY_URL = "https://masonbair.com/hub/nearby";
export const WEEKLY_HOUR = 6;
export const DAILY_HOUR = 8;
// A failed run tries once more the next hour; past that the day is skipped so a broken search can't spend all day.
export const MAX_TRIES = 2;
// About $1.20 on Sundays plus $0.45 a day, so roughly $17 a month.
const DEFAULT_CAP_USD = 20;
const CAPPED_KEY = "nearby:capped";

export type NearbyPlace = { city: string | null; region: string; country: string; private: boolean };
export type RunRow = { kind: Kind; localDate: string; area: string; private: boolean; events: Event[]; picked: Event[]; pinged: boolean; costUsd: number };

export type NearbyStore = {
  place(): Promise<NearbyPlace | null>;
  timeZone(now: Date): Promise<string>;
  getState(key: string): Promise<unknown>;
  setState(key: string, value: unknown): Promise<void>;
  /** Events already pinged in this area. */
  sent(area: string): Promise<Seen>;
  saveSent(seen: Seen): Promise<void>;
  saveRun(run: RunRow): Promise<void>;
  /** This UTC month's nearby spend in USD. */
  spend(now: Date): Promise<number>;
  /** Logs one call to ai_usage; returns its cost in USD. */
  recordUsage(row: { model: ModelId; usage: ClaudeUsage; purpose: string }): Promise<number>;
};

export type NearbyDeps = {
  store: NearbyStore;
  anthropic: Anthropic | null;
  now: () => Date;
  cap: number;
  ntfyTopic: string | undefined;
  fetchFn: typeof fetch;
  /** Fetches a page through the private-address check. */
  fetchPage: (url: string) => Promise<Page | null>;
  sources?: Source[];
  findAccounts?: typeof findAccounts;
};

export type NearbyResult =
  | { ran: null; reason: "not due" | "done today" | "no place" | "no key" | "capped" }
  | { ran: Kind; found: number; dropped: string[]; picked: number; pinged: boolean; costUsd: number; failed: string[] };

/** NEARBY_MONTHLY_BUDGET_USD when it is a number of zero or more, otherwise $20. */
export function nearbyCapUsd(env: Record<string, string | undefined>): number {
  const raw = env.NEARBY_MONTHLY_BUDGET_USD?.trim();
  if (!raw || !/^\d+(\.\d+)?$/.test(raw)) return DEFAULT_CAP_USD;
  return Number(raw);
}

/** Sunday from 06:00 local is the weekly list; other days from 08:00 the daily check. */
export function dueKind(local: { hour: number; weekday: number }): Kind | null {
  if (local.weekday === 0) return local.hour >= WEEKLY_HOUR ? "weekly" : null;
  return local.hour >= DAILY_HOUR ? "daily" : null;
}

type DayState = { date: string; tries: number; done: boolean };
const stateKey = (kind: Kind) => `nearby:${kind}`;

function dayState(raw: unknown, date: string): DayState {
  const s = raw as Partial<DayState> | null;
  return s && s.date === date ? { date, tries: Number(s.tries) || 0, done: s.done === true } : { date, tries: 0, done: false };
}

/** One hourly tick: runs the weekly or daily search when due, pings what's new, and records the run. */
export async function runNearbyJob(deps: NearbyDeps): Promise<NearbyResult> {
  const { store } = deps;
  const now = deps.now();
  const timeZone = await store.timeZone(now);
  const local = localParts(timeZone, now);
  const kind = dueKind(local);
  if (!kind) return { ran: null, reason: "not due" };
  const state = dayState(await store.getState(stateKey(kind)), local.date);
  if (state.done || state.tries >= MAX_TRIES) return { ran: null, reason: "done today" };
  if (!deps.anthropic) return { ran: null, reason: "no key" };

  const month = now.toISOString().slice(0, 7);
  if ((await store.spend(now)) >= deps.cap) {
    if (deps.ntfyTopic && (await store.getState(CAPPED_KEY)) !== month) {
      await notify(deps.ntfyTopic, { title: "Nearby events paused", message: `This month's $${deps.cap} budget is spent. Raise NEARBY_MONTHLY_BUDGET_USD to resume.`, clickUrl: NEARBY_URL }, deps.fetchFn);
      await store.setState(CAPPED_KEY, month);
    }
    return { ran: null, reason: "capped" };
  }
  const place = await store.place();
  const area = place ? (place.city ?? place.region) || place.country : "";
  if (!place || !area) return { ran: null, reason: "no place" };

  await store.setState(stateKey(kind), { ...state, tries: state.tries + 1 });
  let costUsd = 0;
  const search: SearchPlace = { city: place.city, region: place.region, country: place.country, timeZone };
  const topics = parseTopics(await store.getState(TOPICS_KEY));
  const onCharge: OnCharge = async (c) => {
    costUsd += await store.recordUsage(c);
  };
  const saved = parseSaved(await store.getState(accountsKey(area)));
  // Finding groups runs beside the search, not before it, so both fit in the 300 s event function; new groups count from the next run.
  const refresh = kind === "weekly" && needsRefresh(saved, area, local.date) ? (deps.findAccounts ?? findAccounts)(deps.anthropic, search, topics, onCharge) : null;
  const [found, discovered] = await Promise.all([
    gather(deps.sources ?? DEFAULT_SOURCES, {
      anthropic: deps.anthropic,
      place: search,
      today: local.date,
      topics,
      kind,
      accounts: saved?.accounts ?? [],
      onCharge,
      fetchPage: deps.fetchPage,
    }),
    refresh?.catch((e: unknown) => ({ accounts: [], failed: [`accounts: ${e instanceof Error ? e.message : String(e)}`] })) ?? null,
  ]);
  if (discovered && discovered.accounts.length > 0) {
    await store.setState(accountsKey(area), { area, foundOn: local.date, accounts: discovered.accounts });
  }
  const failed = [...found.failed, ...(discovered?.failed ?? [])];

  const seen = await store.sent(area);
  const candidates = kind === "weekly" ? pickWeekly(found.events, seen, area, local.date) : pickDaily(found.events, seen, area, local.date);
  const picked = kind === "weekly" ? capPicks(candidates, WEEKLY_PER_TOPIC) : capPicks(candidates, DAILY_PER_TOPIC, DAILY_MAX);
  let pinged = false;
  if (picked.length > 0 && deps.ntfyTopic) {
    await notify(deps.ntfyTopic, { title: pingTitle(kind, picked.length, area), message: pingBody(picked, local.date), clickUrl: NEARBY_URL }, deps.fetchFn);
    pinged = true;
    // Events left out by the cap count as seen too, or the next daily ping would send them as new.
    const next = markSent(seen, candidates, area, local.date);
    await store.saveSent(Object.fromEntries(candidates.map((e) => [eventKey(e, area), next[eventKey(e, area)]])));
  }
  await store.saveRun({ kind, localDate: local.date, area, private: place.private, events: found.events, picked, pinged, costUsd });
  await store.setState(stateKey(kind), { ...state, tries: state.tries + 1, done: true });
  return { ran: kind, found: found.events.length, dropped: found.dropped, picked: picked.length, pinged, costUsd, failed };
}
