import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test } from "vitest";
import { needsRefresh, parseSaved } from "@/lib/nearby/accounts";
import type { Event } from "@/lib/nearby/event";
import { gather, htmlOrEmpty, type Source, type SourceContext } from "@/lib/nearby/sources";

const TODAY = "2026-11-30";
const ev = (over: Partial<Event> = {}): Event => ({
  title: "Hack night",
  topic: "tech",
  date: "2026-12-02",
  time: "7:00pm",
  recurring: null,
  venue: "Santa Monica",
  url: "https://lu.ma/hack",
  cost: null,
  registration: { required: false, deadline: null, note: null },
  ...over,
});

function ctx(status: Record<string, number> = {}): SourceContext {
  return {
    anthropic: {} as Anthropic,
    place: { city: "Los Angeles", region: "California", country: "United States", timeZone: "America/Los_Angeles" },
    today: TODAY,
    topics: { tech: ["AI meetups"] },
    kind: "daily",
    accounts: [],
    onCharge: async () => {},
    fetchPage: async (url) => (url in status ? { status: status[url], html: null } : url.includes("unreachable") ? null : { status: 200, html: null }),
  };
}

const source = (name: string, events: Event[], failed: string[] = []): Source => ({ name, run: async () => ({ events, failed }) });
const broken = (name: string): Source => ({
  name,
  run: async () => {
    throw new Error("down");
  },
});

describe("gather", () => {
  test("merges sources and keeps only this week's events whose page opens", async () => {
    const result = await gather(
      [
        source("search", [ev(), ev({ title: "Listing", url: "https://www.eventbrite.com/d/ca--los-angeles/networking/" })]),
        source("pages", [ev({ title: "Next month", date: "2027-01-10", url: "https://lu.ma/later" }), ev({ title: "Dead", url: "https://lu.ma/dead" }), ev({ title: "Unreachable", url: "https://unreachable.example/e" })]),
      ],
      ctx({ "https://lu.ma/dead": 404 }),
    );
    expect(result.events.map((e) => e.title)).toEqual(["Hack night"]);
    expect(result.dropped).toEqual(["listing page: https://www.eventbrite.com/d/ca--los-angeles/networking/", "dead: https://lu.ma/dead", "dead: https://unreachable.example/e"]);
  });

  test("merges the same event from two sources, keeps the trusted copy and skips its link check", async () => {
    const checked: string[] = [];
    const c = ctx();
    c.fetchPage = async (url) => {
      checked.push(url);
      return { status: 200, html: null };
    };
    const fromPage = ev({ venue: "From the page" });
    const result = await gather([source("search", [ev({ url: "https://lu.ma/hack/?utm=x" })]), { ...source("pages", [fromPage]), trusted: true }], c);
    expect(result.events).toEqual([fromPage]);
    expect(checked).toEqual([]);
    expect(result.dropped).toEqual([]);
  });

  test("one failing source does not stop the others", async () => {
    const result = await gather([broken("search"), source("pages", [ev()])], ctx());
    expect(result.events).toHaveLength(1);
    expect(result.failed).toEqual(["search: Error: down"]);
  });

  test("throws when nothing came back and a source failed, so the job tries again next hour", async () => {
    await expect(gather([broken("search"), source("pages", [], ["https://a.example/1"])], ctx())).rejects.toThrow("sources failed");
    // The Claude outage case: search fails, and group pages have no saved groups yet so they report nothing at all.
    await expect(gather([broken("search"), source("pages", [])], ctx())).rejects.toThrow("sources failed");
  });

  test("an empty week with no failures is not an error", async () => {
    expect((await gather([source("search", []), source("pages", [])], ctx())).events).toEqual([]);
  });
});

describe("saved accounts", () => {
  const saved = { area: "Los Angeles", foundOn: "2026-11-01", accounts: [{ name: "LA D&D", topic: "hobbies", pages: ["https://www.meetup.com/la-dnd/"], instagram: null }] };

  test("refresh when missing, for another city, or a month old", () => {
    expect(needsRefresh(null, "Los Angeles", TODAY)).toBe(true);
    expect(needsRefresh(saved, "San Diego", TODAY)).toBe(true);
    expect(needsRefresh(saved, "Los Angeles", "2026-12-01")).toBe(true);
    expect(needsRefresh(saved, "Los Angeles", TODAY)).toBe(false);
  });

  test("drops stored accounts with a non-https page or a bad handle", () => {
    const raw = { ...saved, accounts: [...saved.accounts, { name: "Bad", topic: "x", pages: ["http://insecure.example"], instagram: null }, { name: "Bad2", topic: "x", pages: ["https://ok.example"], instagram: "not a handle!" }] };
    expect(parseSaved(raw)?.accounts.map((a) => a.name)).toEqual(["LA D&D"]);
    expect(parseSaved({ nope: true })).toBeNull();
  });
});

test("a page that answers without HTML has no events; only unreachable or error pages fail", async () => {
  const fetchPage: SourceContext["fetchPage"] = async (url) =>
    url.endsWith("json") ? { status: 200, html: null } : url.endsWith("gone") ? { status: 404, html: null } : null;
  expect(await htmlOrEmpty(fetchPage, "https://dice.fm/api/json")).toBe("");
  expect(await htmlOrEmpty(fetchPage, "https://example.org/gone")).toBeNull();
  expect(await htmlOrEmpty(fetchPage, "https://10.0.0.1/private")).toBeNull();
});
