import { describe, expect, test } from "vitest";
import type { Event } from "@/lib/nearby/event";
import { publicPicks, type WeeklyRun } from "@/lib/nearby/public";
import type { Place } from "@/lib/now";

const TODAY = "2026-11-30";
const ev = (over: Partial<Event> = {}): Event => ({
  title: "LA Tech Mixer",
  topic: "tech",
  date: "2026-12-03",
  time: "6:00pm",
  recurring: null,
  venue: "LouLou, 395 Santa Monica Place",
  url: "https://lu.ma/mixer",
  cost: null,
  registration: { required: false, deadline: null, note: null },
  ...over,
});
const run = (over: Partial<WeeklyRun> = {}): WeeklyRun => ({ area: "Los Angeles", private: false, localDate: "2026-11-29", picked: [ev()], ...over });
const la: Place = { city: "Los Angeles", region: "California", country: "United States", private: false, updatedAt: "2026-11-30T10:00:00Z" };

describe("publicPicks", () => {
  test("shows name, link and weekday only, never the venue", () => {
    const picks = publicPicks(run(), la, TODAY);
    expect(picks).toEqual([{ title: "LA Tech Mixer", url: "https://lu.ma/mixer", day: "Thu" }]);
    expect(JSON.stringify(picks)).not.toContain("Santa Monica");
  });

  test("hides everything at a private place, or for a run marked private", () => {
    expect(publicPicks(run(), { ...la, city: null, private: true }, TODAY)).toEqual([]);
    expect(publicPicks(run({ private: true }), la, TODAY)).toEqual([]);
  });

  test("hides a list from a city Mason has left", () => {
    expect(publicPicks(run({ area: "San Diego" }), la, TODAY)).toEqual([]);
  });

  test("hides a list more than a week old", () => {
    expect(publicPicks(run({ localDate: "2026-11-22" }), la, TODAY)).toEqual([]);
  });

  test("keeps the next three upcoming events with https links, soonest first", () => {
    const picked = [
      ev({ title: "past", date: "2026-11-29", url: "https://a.com/1" }),
      ev({ title: "d", date: "2026-12-05", url: "https://a.com/2" }),
      ev({ title: "b", date: "2026-12-01", url: "https://a.com/3" }),
      ev({ title: "plain http", date: "2026-11-30", url: "http://a.com/4" }),
      ev({ title: "c", date: "2026-12-02", url: "https://a.com/5" }),
      ev({ title: "a", date: "2026-11-30", url: "https://a.com/6" }),
    ];
    expect(publicPicks(run({ picked }), la, TODAY).map((p) => p.title)).toEqual(["a", "b", "c"]);
  });
});
