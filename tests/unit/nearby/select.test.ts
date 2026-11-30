import { expect, test } from "vitest";
import type { Event } from "@/lib/nearby/event";
import { parseEvents } from "@/lib/nearby/event";
import { pingBody, MAX_BYTES } from "@/lib/nearby/format";
import { markSent, pickDaily, pickWeekly } from "@/lib/nearby/select";

const TODAY = "2026-11-22";
const ev = (over: Partial<Event> = {}): Event => ({
  title: "Hack night",
  topic: "tech",
  date: "2026-11-25",
  time: "7:00pm",
  recurring: null,
  venue: "Santa Monica",
  url: "https://lu.ma/hack-night",
  cost: "Free",
  registration: { required: false, deadline: null, note: null },
  ...over,
});
const runClub = ev({ title: "Silverlake Run Club", topic: "moving", recurring: "every Tuesday 7pm", url: "https://instagram.com/x/1" });

test("weekly drops events outside the 7-day window", () => {
  const got = pickWeekly([ev({ date: "2026-11-21" }), ev({ date: "2026-11-30" }), ev()], {}, "LA", TODAY);
  expect(got.map((e) => e.date)).toEqual(["2026-11-25"]);
});

test("weekly puts registration deadlines first, soonest first", () => {
  const a = ev({ title: "A", url: "https://a.com", date: "2026-11-23", venue: "Venue A" });
  const b = ev({ title: "B", url: "https://b.com", venue: "Venue B", registration: { required: true, deadline: "2026-11-24", note: null } });
  const c = ev({ title: "C", url: "https://c.com", venue: "Venue C", registration: { required: true, deadline: "2026-11-23", note: null } });
  expect(pickWeekly([a, b, c], {}, "LA", TODAY).map((e) => e.title)).toEqual(["C", "B", "A"]);
});

test("a repeating event shows once per city, even with a new URL next week", () => {
  const seen = markSent({}, [runClub], "LA", TODAY);
  const nextWeek = { ...runClub, url: "https://instagram.com/x/2", date: "2026-12-01" };
  expect(pickWeekly([nextWeek], seen, "LA", "2026-11-29").length).toBe(0);
  expect(pickWeekly([nextWeek], seen, "Denver", "2026-11-29").length).toBe(1);
});

test("daily is silent for events already sent", () => {
  const seen = markSent({}, [ev()], "LA", TODAY);
  expect(pickDaily([ev()], seen, "LA", "2026-11-23").length).toBe(0);
});

test("daily pings a new event", () => {
  const seen = markSent({}, [ev()], "LA", TODAY);
  const fresh = ev({ title: "New", url: "https://lu.ma/new", venue: "Echo Park" });
  expect(pickDaily([ev(), fresh], seen, "LA", "2026-11-23").map((e) => e.title)).toEqual(["New"]);
});

test("daily warns once when a known event's deadline is 2 days out", () => {
  const e = ev({ registration: { required: true, deadline: "2026-11-24", note: null } });
  let seen = markSent({}, [e], "LA", "2026-11-18");
  expect(pickDaily([e], seen, "LA", "2026-11-21").length, "3 days out: quiet").toBe(0);
  expect(pickDaily([e], seen, "LA", "2026-11-22").length, "2 days out: warn").toBe(1);
  seen = markSent(seen, [e], "LA", "2026-11-22");
  expect(pickDaily([e], seen, "LA", "2026-11-23").length, "already warned").toBe(0);
});

test("same event listed twice (tracking params) counts once", () => {
  const got = pickWeekly([ev(), ev({ url: "https://www.lu.ma/hack-night/?utm=x" })], {}, "LA", TODAY);
  expect(got.length).toBe(1);
});

test("parseEvents drops events with a bad URL or date", () => {
  const got = parseEvents([ev(), { ...ev(), url: "not a url" }, { ...ev(), date: "Nov 25" }, null]);
  expect(got.length).toBe(1);
});

test("ping body stays under the ntfy limit and says how many were left out", () => {
  const many = Array.from({ length: 80 }, (_, i) => ev({ title: `Event ${i} with a fairly long name`, url: `https://lu.ma/e${i}` }));
  const body = pingBody(many, TODAY);
  expect(Buffer.byteLength(body) <= MAX_BYTES + 60).toBe(true);
  expect(body).toMatch(/\+\d+ more/);
});


test("listing pages are not event links", async () => {
  const { isListingPage } = await import("@/lib/nearby/select");
  for (const url of [
    "https://www.eventbrite.com/d/ca--los-angeles/networking/",
    "https://www.eventbrite.com/o/los-angeles-fun-events-51028243703",
    "https://www.meetup.com/find/us--ca--los-angeles/dnd/",
    "https://www.meetup.com/lahikingandfitness/",
    "https://www.yogajournal.com/practice/free-yoga-classes-near-me/",
    "https://grass.camp/en-US/blog/best-run-clubs-los-angeles-social-dating",
    "https://cocusocial.com/cooking-classes/LosAngeles",
    "https://www.eataly.com/us_en/classes-and-events/los-angeles",
    "https://www.cozymeal.com/los-angeles/cooking-classes/baking",
  ])
    expect(isListingPage(url), url).toBe(true);
  for (const url of [
    "https://www.eventbrite.com/e/la-tech-mixer-2026-tickets-2003678233534",
    "https://luma.com/npb2m66b",
    "https://www.meetup.com/lahikingandfitness/events/311234567/",
    "https://www.usalproject.com/events/usal-community-climb-night",
    "https://www.cozymeal.com/los-angeles/cooking-classes/baking/macarons-123",
    "https://classbento.com/chinese-cooking-class-los-angeles",
  ])
    expect(isListingPage(url), url).toBe(false);
});

test("two listings of the same day, time and venue count once", () => {
  const a = ev({ title: "LA Tech Startups Pitch", url: "https://www.eventbrite.com/e/1", date: "2026-11-23", venue: "The Lincoln, Venice" });
  const b = ev({ title: "Tech Startups Pitch LA", url: "https://www.eventbrite.com/e/2", date: "2026-11-23", venue: "The Lincoln, 2536 Lincoln Blvd" });
  expect(pickWeekly([a, b], {}, "LA", TODAY).length).toBe(1);
  const c = ev({ title: "LA Tech Startups, Investors, Experts Networking & Pitch Event", url: "https://www.eventbrite.com/e/3", date: "2026-11-23", venue: "The Lincoln, Los Angeles (Venice area)" });
  const d = ev({ title: "Tech Startups, Investors, Professionals Pitch & Networking LA", url: "https://www.eventbrite.com/e/4", date: "2026-11-23", venue: "2536 Lincoln Blvd, Los Angeles" });
  expect(pickWeekly([c, d], {}, "LA", TODAY).length).toBe(1);
  const yoga = ev({ title: "Sunset yoga", url: "https://lu.ma/yoga", date: "2026-11-23", venue: "The Lincoln, Los Angeles (Venice area)" });
  expect(pickWeekly([c, yoga], {}, "LA", TODAY).length, "different event, same time").toBe(2);
});
