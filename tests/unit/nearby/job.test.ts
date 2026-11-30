import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test, vi } from "vitest";
import type { Event } from "@/lib/nearby/event";
import { dueKind, MAX_TRIES, nearbyCapUsd, runNearbyJob, type NearbyPlace, type NearbyStore, type RunRow } from "@/lib/nearby/job";
import type { Seen } from "@/lib/nearby/select";
import { DEFAULT_TOPICS, parseTopics, topicsFromText, topicsText } from "@/lib/nearby/topics";

const LA = "America/Los_Angeles";
// 2026-11-22 is a Sunday; 14:00 UTC is 06:00 in Los Angeles.
const SUNDAY_6AM = new Date("2026-11-22T14:00:00Z");
const SUNDAY_5AM = new Date("2026-11-22T13:00:00Z");
const MONDAY_8AM = new Date("2026-11-23T16:00:00Z");

const ev = (over: Partial<Event> = {}): Event => ({
  title: "Hack night",
  topic: "tech",
  date: "2026-11-25",
  time: "7:00pm",
  recurring: null,
  venue: "Santa Monica",
  url: "https://lu.ma/hack-night",
  cost: null,
  registration: { required: false, deadline: null, note: null },
  ...over,
});

function fakeStore(opts: { place?: NearbyPlace | null; spend?: number; state?: Record<string, unknown>; sent?: Seen } = {}) {
  const state: Record<string, unknown> = { ...opts.state };
  const runs: RunRow[] = [];
  const sent: Seen = { ...opts.sent };
  const store: NearbyStore = {
    place: async () => (opts.place === undefined ? { city: "Los Angeles", region: "California", country: "United States", private: false } : opts.place),
    timeZone: async () => LA,
    getState: async (k) => state[k] ?? null,
    setState: async (k, v) => {
      state[k] = v;
    },
    sent: async () => sent,
    saveSent: async (s) => {
      Object.assign(sent, s);
    },
    saveRun: async (r) => {
      runs.push(r);
    },
    spend: async () => opts.spend ?? 0,
    recordUsage: async () => 0.25,
  };
  return { store, state, runs, sent };
}

function deps(store: NearbyStore, now: Date, find: unknown) {
  const fetchFn = vi.fn(async () => new Response("ok")) as unknown as typeof fetch;
  return {
    store,
    anthropic: {} as Anthropic,
    now: () => now,
    cap: 15,
    ntfyTopic: "topic",
    fetchFn,
    find: find as never,
  };
}

const finding = (events: Event[]) =>
  vi.fn(async (_a: unknown, _p: unknown, _d: unknown, _t: unknown, _k: unknown, onCharge: (c: unknown) => Promise<void>) => {
    await onCharge({ model: "claude-opus-5-5", usage: { input_tokens: 1, output_tokens: 1 }, purpose: "x" });
    return { events, dropped: [], failed: [] };
  });

describe("dueKind", () => {
  test("Sunday from 06:00 is weekly, before is nothing", () => {
    expect(dueKind({ weekday: 0, hour: 6 })).toBe("weekly");
    expect(dueKind({ weekday: 0, hour: 5 })).toBe(null);
  });
  test("other days from 08:00 are daily", () => {
    expect(dueKind({ weekday: 1, hour: 8 })).toBe("daily");
    expect(dueKind({ weekday: 3, hour: 7 })).toBe(null);
  });
});

describe("runNearbyJob", () => {
  test("Sunday 06:00 in Mason's zone runs the weekly search, pings, and records sent events", async () => {
    const { store, runs, sent } = fakeStore();
    const find = finding([ev()]);
    const d = deps(store, SUNDAY_6AM, find);
    const result = await runNearbyJob(d);
    expect(result).toMatchObject({ ran: "weekly", picked: 1, pinged: true, costUsd: 0.25 });
    expect(find.mock.calls[0][4]).toBe("weekly");
    expect(runs[0]).toMatchObject({ kind: "weekly", localDate: "2026-11-22", area: "Los Angeles", pinged: true });
    expect(Object.keys(sent)).toHaveLength(1);
    const body = JSON.parse(String((d.fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body));
    expect(body).toMatchObject({ topic: "topic", title: "This week near Los Angeles: 1 events", click: "https://masonbair.com/hub/nearby" });
  });

  test("an hour before is quiet and spends nothing", async () => {
    const { store } = fakeStore();
    const find = finding([ev()]);
    expect(await runNearbyJob(deps(store, SUNDAY_5AM, find))).toEqual({ ran: null, reason: "not due" });
    expect(find).not.toHaveBeenCalled();
  });

  test("runs once a day: the next hourly tick does nothing", async () => {
    const { store } = fakeStore();
    const find = finding([ev()]);
    await runNearbyJob(deps(store, SUNDAY_6AM, find));
    expect(await runNearbyJob(deps(store, new Date("2026-11-22T15:00:00Z"), find))).toEqual({ ran: null, reason: "done today" });
    expect(find).toHaveBeenCalledTimes(1);
  });

  test("a failed search tries again next hour, then stops for the day", async () => {
    const { store } = fakeStore();
    const failing = vi.fn(async () => {
      throw new Error("boom");
    });
    for (let i = 0; i < MAX_TRIES; i++) await expect(runNearbyJob(deps(store, MONDAY_8AM, failing))).rejects.toThrow("boom");
    expect(await runNearbyJob(deps(store, MONDAY_8AM, failing))).toEqual({ ran: null, reason: "done today" });
    expect(failing).toHaveBeenCalledTimes(MAX_TRIES);
  });

  test("daily stays silent when nothing is new", async () => {
    const { store, runs } = fakeStore();
    await runNearbyJob(deps(store, SUNDAY_6AM, finding([ev()])));
    const d = deps(store, MONDAY_8AM, finding([ev()]));
    expect(await runNearbyJob(d)).toMatchObject({ ran: "daily", picked: 0, pinged: false });
    expect(d.fetchFn).not.toHaveBeenCalled();
    expect(runs).toHaveLength(2);
  });

  test("stops at the monthly cap and alerts once", async () => {
    const { store } = fakeStore({ spend: 15 });
    const find = finding([ev()]);
    const d = deps(store, SUNDAY_6AM, find);
    expect(await runNearbyJob(d)).toEqual({ ran: null, reason: "capped" });
    await runNearbyJob(d);
    expect(find).not.toHaveBeenCalled();
    expect(d.fetchFn).toHaveBeenCalledTimes(1);
  });

  test("a private place searches the region and marks the run private", async () => {
    const { store, runs } = fakeStore({ place: { city: null, region: "California", country: "United States", private: true } });
    const find = finding([ev()]);
    await runNearbyJob(deps(store, SUNDAY_6AM, find));
    expect(find.mock.calls[0][1]).toMatchObject({ city: null, region: "California", timeZone: LA });
    expect(runs[0]).toMatchObject({ area: "California", private: true });
  });

  test("no place yet means no search", async () => {
    const { store } = fakeStore({ place: null });
    const find = finding([ev()]);
    expect(await runNearbyJob(deps(store, SUNDAY_6AM, find))).toEqual({ ran: null, reason: "no place" });
  });
});

describe("topics", () => {
  test("text round-trips", () => {
    expect(topicsFromText(topicsText(DEFAULT_TOPICS))).toEqual(DEFAULT_TOPICS);
  });
  test("a line without a colon is refused with the line named", () => {
    expect(() => topicsFromText("tech AI meetups")).toThrow(/tech AI meetups/);
  });
  test("bad stored topics fall back to the defaults", () => {
    expect(parseTopics({ tech: "not a list" })).toEqual(DEFAULT_TOPICS);
    expect(parseTopics(null)).toEqual(DEFAULT_TOPICS);
  });
});

test("nearbyCapUsd reads the env, defaulting to $15", () => {
  expect(nearbyCapUsd({})).toBe(15);
  expect(nearbyCapUsd({ NEARBY_MONTHLY_BUDGET_USD: "8.5" })).toBe(8.5);
  expect(nearbyCapUsd({ NEARBY_MONTHLY_BUDGET_USD: "lots" })).toBe(15);
});
