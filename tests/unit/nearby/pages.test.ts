import { describe, expect, test, vi } from "vitest";
import { eventsFromHtml, hubLinks, readAccountPages } from "@/lib/nearby/pages";

const LA = "America/Los_Angeles";
const script = (type: string, data: unknown) => `<script type="${type}">${JSON.stringify(data)}</script>`;
const ldJson = (data: unknown) => `<html><head>${script("application/ld+json", data)}</head></html>`;

describe("eventsFromHtml", () => {
  test("reads a schema.org event in Mason's zone, marks sign-up sites as needing registration", () => {
    const html = ldJson({
      "@context": "https://schema.org",
      "@type": "SocialEvent",
      name: "LA Tech Mixer",
      startDate: "2026-12-04T02:00:00Z",
      url: "https://www.eventbrite.com/e/la-tech-mixer-123",
      location: { "@type": "Place", name: "LouLou, Santa Monica" },
      isAccessibleForFree: true,
    });
    expect(eventsFromHtml(html, "https://www.eventbrite.com/o/org-1", "tech", LA)).toEqual([
      {
        title: "LA Tech Mixer",
        topic: "tech",
        date: "2026-12-03",
        time: "6:00pm",
        recurring: null,
        venue: "LouLou, Santa Monica",
        url: "https://www.eventbrite.com/e/la-tech-mixer-123",
        cost: "Free",
        registration: { required: true, deadline: null, note: null },
      },
    ]);
  });

  test("reads Meetup's page data and looks up its venue reference", () => {
    const next = {
      props: {
        pageProps: {
          __APOLLO_STATE__: {
            "Venue:9": { __typename: "Venue", name: "Arcadia Games" },
            "Event:1": { __typename: "Event", title: "D&D one-shot", dateTime: "2026-12-05T12:30:00-08:00", eventUrl: "https://www.meetup.com/la-dnd/events/1/", venue: { __ref: "Venue:9" } },
          },
        },
      },
    };
    const [e] = eventsFromHtml(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(next)}</script>`, "https://www.meetup.com/la-dnd/", "hobbies", LA);
    expect(e).toMatchObject({ title: "D&D one-shot", date: "2026-12-05", time: "12:30pm", venue: "Arcadia Games" });
  });

  test("turns a Luma slug into its event link", () => {
    const html = script("application/json", { events: [{ name: "AI Breakfast", start_at: "2026-12-01T16:30:00Z", url: "4wzc30o7" }] });
    expect(eventsFromHtml(html, "https://luma.com/la", "tech", LA)[0].url).toBe("https://luma.com/4wzc30o7");
  });

  test("skips online, full, cancelled, undated and non-https events", () => {
    const base = { "@type": "Event", startDate: "2026-12-04T02:00:00Z", url: "https://lu.ma/x" };
    const html = ldJson([
      { ...base, name: "Webinar", eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode" },
      { ...base, name: "FULL - Bowling" },
      { ...base, name: "Gone", eventStatus: "https://schema.org/EventCancelled" },
      { "@type": "Event", name: "No date", url: "https://lu.ma/y" },
      { ...base, name: "Plain http", url: "http://example.com/e" },
    ]);
    expect(eventsFromHtml(html, "https://lu.ma/cal", "x", LA)).toEqual([]);
  });

  test("decodes HTML-escaped text inside the JSON", () => {
    const html = ldJson({ "@type": "Event", name: "AI &amp; Tech &#8211; Mixer", startDate: "2026-12-04T02:00:00Z", url: "https://allevents.in/la/1" });
    expect(eventsFromHtml(html, "https://allevents.in/la", "tech", LA)[0].title).toBe("AI & Tech \u2013 Mixer");
  });

  test("an all-day date stays on its own day", () => {
    const html = ldJson({ "@type": "Event", name: "Craft fair", startDate: "2026-12-06", url: "https://example.org/fair" });
    expect(eventsFromHtml(html, "https://example.org/", "people", LA)[0]).toMatchObject({ date: "2026-12-06", time: null });
  });

  test("a broken JSON block does not stop the others", () => {
    const html = `<script type="application/ld+json">{not json</script>${script("application/ld+json", { "@type": "Event", name: "Ok", startDate: "2026-12-04T02:00:00Z", url: "https://lu.ma/ok" })}`;
    expect(eventsFromHtml(html, "https://lu.ma/", "x", LA)).toHaveLength(1);
  });
});

describe("hubLinks", () => {
  test("keeps up to three links to sign-up sites from a link-in-bio page", () => {
    const html = ['<a href="https://instagram.com/club">IG</a>', '<a href="https://www.eventbrite.com/o/club-1">EB</a>', '<a href="https://heylo.group/club">Heylo</a>', '<a href="https://lu.ma/club">Luma</a>', '<a href="https://partiful.com/e/1">P</a>'].join("");
    expect(hubLinks(html, "https://linktr.ee/club")).toEqual(["https://www.eventbrite.com/o/club-1", "https://heylo.group/club", "https://lu.ma/club"]);
  });
});

describe("readAccountPages", () => {
  test("follows a link-in-bio page one step and reports pages that failed", async () => {
    const pages: Record<string, string> = {
      "https://linktr.ee/club": '<a href="https://www.eventbrite.com/o/club-1">tickets</a>',
      "https://www.eventbrite.com/o/club-1": ldJson({ "@type": "Event", name: "Club run", startDate: "2026-12-04T02:00:00Z", url: "https://www.eventbrite.com/e/club-run-1" }),
    };
    const fetchHtml = vi.fn(async (url: string) => pages[url] ?? null);
    const result = await readAccountPages(
      [
        { name: "Club", topic: "moving", pages: ["https://linktr.ee/club"], instagram: "club" },
        { name: "Gone", topic: "moving", pages: ["https://example.org/gone"], instagram: null },
      ],
      fetchHtml,
      LA,
      { maxPages: 10, concurrency: 2 },
    );
    expect(result.events.map((e) => e.title)).toEqual(["Club run"]);
    expect(result.failed).toEqual(["https://example.org/gone"]);
  });

  test("never fetches more than maxPages", async () => {
    const fetchHtml = vi.fn(async () => "<html></html>");
    const accounts = Array.from({ length: 10 }, (_, i) => ({ name: `g${i}`, topic: "t", pages: [`https://example.org/${i}`], instagram: null }));
    await readAccountPages(accounts, fetchHtml, LA, { maxPages: 4, concurrency: 3 });
    expect(fetchHtml).toHaveBeenCalledTimes(4);
  });
});
