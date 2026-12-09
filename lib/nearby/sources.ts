import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { Page } from "@/lib/news/shared-fetch";
import { addDays } from "./dates";
import type { Event } from "./event";
import { readAccountPages, type Account } from "./pages";
import { reasonText, searchEvents, type Kind, type OnCharge, type SearchPlace } from "./search";
import { eventKey, keepEventPages, WINDOW_DAYS } from "./select";
import type { Topics } from "./topics";

const MAX_ACCOUNT_PAGES = 40;
const PAGE_CONCURRENCY = 6;

/** Everything a source may use; `fetchPage` refuses private network addresses. */
export type SourceContext = {
  anthropic: Anthropic;
  place: SearchPlace;
  today: string;
  topics: Topics;
  kind: Kind;
  /** Local groups saved for this city; a later per-account source (Instagram posts) reads their handles. */
  accounts: Account[];
  onCharge: OnCharge;
  fetchPage: (url: string) => Promise<Page | null>;
};

/** One way of finding events; its events are checked later, so a source may return listing pages or dead links. */
export type Source = {
  name: string;
  /** True when events come from the hosting site's own data, so their links need no check. */
  trusted?: boolean;
  run: (ctx: SourceContext) => Promise<{ events: Event[]; failed: string[] }>;
};

export const webSearch: Source = {
  name: "web search",
  run: (ctx) => searchEvents(ctx.anthropic, ctx.place, ctx.today, ctx.topics, ctx.kind, ctx.onCharge),
};

// Dice, Fever and Partiful can answer with JSON or an empty app shell: that is a page with no events, not a failure.
export async function htmlOrEmpty(fetchPage: SourceContext["fetchPage"], url: string): Promise<string | null> {
  const page = await fetchPage(url);
  if (!page || page.status >= 400) return null;
  return page.html ?? "";
}

export const accountPages: Source = {
  name: "group pages",
  trusted: true,
  run: (ctx) =>
    readAccountPages(ctx.accounts, (url) => htmlOrEmpty(ctx.fetchPage, url), ctx.place.timeZone, {
      maxPages: MAX_ACCOUNT_PAGES,
      concurrency: PAGE_CONCURRENCY,
    }),
};

export const DEFAULT_SOURCES: Source[] = [webSearch, accountPages];

// Meetup and Eventbrite often answer bots with 403 or 429, so only a clear "not found" or no answer counts as dead.
async function linkOpens(url: string, fetchPage: SourceContext["fetchPage"]): Promise<boolean> {
  const page = await fetchPage(url);
  return page !== null && page.status !== 404 && page.status !== 410;
}

export type GatherResult = { events: Event[]; dropped: string[]; failed: string[] };

/** Runs every source together and keeps events whose own page opens; throws when nothing came back and something failed. */
export async function gather(sources: Source[], ctx: SourceContext): Promise<GatherResult> {
  const results = await Promise.allSettled(sources.map((s) => s.run(ctx)));
  const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`${sources[i].name}: ${reasonText(r.reason)}`] : r.value.failed));
  const tagged = results.flatMap((r, i) => (r.status === "fulfilled" ? r.value.events.map((event) => ({ event, trusted: !!sources[i].trusted })) : []));
  // No events plus any failure is treated as a failed run, so a Claude outage gets the next hour's retry instead of an empty day.
  if (tagged.length === 0 && failed.length > 0) throw new Error(`no events, and sources failed: ${failed.slice(0, 5).join("; ")}`);
  // Group pages list months ahead; checking links outside the week would only cost fetches.
  const last = addDays(ctx.today, WINDOW_DAYS);
  // Two listing pages often carry the same event; the trusted copy wins so its link needs no check.
  const unique = new Map<string, { event: Event; trusted: boolean }>();
  for (const t of tagged) {
    if (t.event.date < ctx.today || t.event.date > last) continue;
    const key = eventKey(t.event, ctx.place.city ?? ctx.place.region);
    if (!unique.has(key) || (t.trusted && !unique.get(key)!.trusted)) unique.set(key, t);
  }
  const trusted = new Set([...unique.values()].filter((t) => t.trusted).map((t) => t.event));
  const pages = keepEventPages([...unique.values()].map((t) => t.event));
  const alive = await Promise.all(pages.map((e) => trusted.has(e) || linkOpens(e.url, ctx.fetchPage)));
  return {
    events: pages.filter((_, i) => alive[i]),
    dropped: [...[...unique.values()].filter((t) => !pages.includes(t.event)).map((t) => `listing page: ${t.event.url}`), ...pages.filter((_, i) => !alive[i]).map((e) => `dead: ${e.url}`)],
    failed,
  };
}
