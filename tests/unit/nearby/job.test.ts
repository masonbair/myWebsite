import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test, vi } from "vitest";
import type { Event } from "@/lib/nearby/event";
import { dueKind, MAX_TRIES, nearbyCapUsd, runNearbyJob, type NearbyPlace, type NearbyStore, type RunRow } from "@/lib/nearby/job";
import type { Account } from "@/lib/nearby/pages";
import type { Seen } from "@/lib/nearby/select";
import type { Source, SourceContext } from "@/lib/nearby/sources";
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

type Run = Source["run"] & ReturnType<typeof vi.fn>;

function deps(store: NearbyStore, now: Date, run: Source["run"], accounts: Account[] = []) {
  const fetchFn = vi.fn(async () => new Response("ok")) as unknown as typeof fetch;
  const findAccounts = vi.fn(async () => ({ accounts, failed: [] }));
  return {
    store,
    anthropic: {} as Anthropic,
    now: () => now,
    cap: 15,
    ntfyTopic: "topic",
    fetchFn,
    fetchPage: async () => ({ status: 200, html: null }),
    sources: [{ name: "stub", run }],
    findAccounts: findAccounts as never,
    findAccountsMock: findAccounts,
  };
}

const finding = (events: Event[]): Run =>
  vi.fn(async (ctx: SourceContext) => {
    await ctx.onCharge({ model: "claude-opus-5-5", usage: { input_tokens: 1, output_tokens: 1 }, purpose: "x" });
    return { events, failed: [] };
  }) as Run;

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
    expect(find.mock.calls[0][0].kind).toBe("weekly");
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
    }) as Run;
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
    expect(find.mock.calls[0][0].place).toMatchObject({ city: null, region: "California", timeZone: LA });
    expect(runs[0]).toMatchObject({ area: "California", private: true });
  });

  test("a Sunday with no saved groups finds them beside the search and saves them for later runs", async () => {
    const { store, state } = fakeStore();
    const group: Account = { name: "LA D&D", topic: "hobbies", pages: ["https://www.meetup.com/la-dnd/"], instagram: null };
    const find = finding([ev()]);
    const d = deps(store, SUNDAY_6AM, find, [group]);
    await runNearbyJob(d);
    expect(d.findAccountsMock).toHaveBeenCalledTimes(1);
    expect(find.mock.calls[0][0].accounts).toEqual([]);
    expect(state["nearby:accounts:los-angeles"]).toEqual({ area: "Los Angeles", foundOn: "2026-11-22", accounts: [group] });

    const daily = deps(store, MONDAY_8AM, find);
    await runNearbyJob(daily);
    expect(daily.findAccountsMock).not.toHaveBeenCalled();
    expect(find.mock.calls[1][0].accounts).toEqual([group]);
  });

  test("a failed group search keeps the old list and still sends the week", async () => {
    const old: Account = { name: "Old club", topic: "moving", pages: ["https://lu.ma/old"], instagram: null };
    const { store, state } = fakeStore({ state: { "nearby:accounts:los-angeles": { area: "Los Angeles", foundOn: "2026-10-01", accounts: [old] } } });
    const d = deps(store, SUNDAY_6AM, finding([ev()]));
    d.findAccounts = vi.fn(async () => {
      throw new Error("search down");
    }) as never;
    const result = await runNearbyJob(d);
    expect(result).toMatchObject({ ran: "weekly", pinged: true, failed: ["accounts: search down"] });
    expect((state["nearby:accounts:los-angeles"] as { accounts: Account[] }).accounts).toEqual([old]);
  });

  test("events left out by the weekly cap count as seen, so the next day does not ping them as new", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ev({ title: `run ${i}`, topic: "moving", url: `https://lu.ma/run-${i}` }));
    const { store, sent } = fakeStore();
    expect(await runNearbyJob(deps(store, SUNDAY_6AM, finding(many)))).toMatchObject({ picked: 8 });
    expect(Object.keys(sent)).toHaveLength(12);
    expect(await runNearbyJob(deps(store, MONDAY_8AM, finding(many)))).toMatchObject({ ran: "daily", picked: 0, pinged: false });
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

test("nearbyCapUsd reads the env, defaulting to $20", () => {
  expect(nearbyCapUsd({})).toBe(20);
  expect(nearbyCapUsd({ NEARBY_MONTHLY_BUDGET_USD: "8.5" })).toBe(8.5);
  expect(nearbyCapUsd({ NEARBY_MONTHLY_BUDGET_USD: "lots" })).toBe(20);
});
