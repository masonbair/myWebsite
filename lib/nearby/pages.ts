import { localParts } from "./dates";
import type { Event } from "./event";

/** A local group or listing page found for a city: where it posts dated events, and its Instagram handle when known. */
export type Account = { name: string; topic: string; pages: string[]; instagram: string | null };
export type FetchHtml = (url: string) => Promise<string | null>;

// Sign-up sites: an event listed there needs an RSVP or ticket.
const SIGNUP_HOSTS = ["eventbrite.", "meetup.com", "lu.ma", "luma.com", "heylo.", "partiful.com", "dice.fm", "feverup.com", "ra.co"];
// Link-in-bio pages list no events themselves, so their links to sign-up sites are read one step further.
const LINK_HUBS = ["linktr.ee", "beacons.ai", "bio.link", "lnk.bio"];
const MAX_HUB_LINKS = 3;
const MAX_TITLE = 200;

const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");
const isSignupHost = (url: string) => SIGNUP_HOSTS.some((h) => hostOf(url).includes(h));
export const isLinkHub = (url: string) => LINK_HUBS.some((h) => hostOf(url) === h);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
// Some sites (AllEvents) put HTML-escaped text inside their JSON, so "&amp;" would reach the phone as written.
function unescape(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    const c = code.toLowerCase();
    if (!c.startsWith("#")) return ENTITIES[c] ?? m;
    const n = c.startsWith("#x") ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
    return n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? unescape(v.trim()) : null);

function jsonBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  const re = /<script\b[^>]*type=["'](application\/ld\+json|application\/json)["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    try {
      out.push(JSON.parse(m[2]));
    } catch {
      // A broken block on one site should not stop the others.
    }
  }
  return out;
}

function walk(node: unknown, visit: (o: Record<string, unknown>) => void, depth = 0): void {
  if (depth > 40) return;
  if (Array.isArray(node)) for (const n of node) walk(n, visit, depth + 1);
  else if (isObj(node)) {
    visit(node);
    for (const v of Object.values(node)) walk(v, visit, depth + 1);
  }
}

type Raw = { title: string; start: string; url: string; venue: string; free: boolean; online: boolean; closed: boolean };
type Refs = Map<string, Record<string, unknown>>;

// Meetup's page data keeps venues in separate "Venue:123" entries that events point to with {__ref}.
function refsOf(block: unknown): Refs {
  const refs: Refs = new Map();
  walk(block, (o) => {
    for (const [k, v] of Object.entries(o)) if (/^[A-Z]\w*:\S+$/.test(k) && isObj(v)) refs.set(k, v);
  });
  return refs;
}

const CLOSED_TITLE = /^\s*(FULL|SOLD OUT|CANCELL?ED)\b/i;

const isEventType = (t: unknown) => (Array.isArray(t) ? t : [t]).some((x) => typeof x === "string" && /Event$/.test(x));

// schema.org Event (Eventbrite, AllEvents, Dice and most sites), Meetup's Apollo "Event", and Luma's {name, start_at, url}.
function rawEvent(o: Record<string, unknown>, refs: Refs): Raw | null {
  const title = str(o.name) ?? str(o.title);
  const start = str(o.startDate) ?? str(o.dateTime) ?? str(o.start_at);
  const url = str(o.url) ?? str(o.eventUrl);
  const typed = isEventType(o["@type"]) || o.__typename === "Event" || "start_at" in o;
  if (!typed || !title || !start || !url) return null;
  const location = isObj(o.location) ? o.location : null;
  const venueRef = isObj(o.venue) && typeof o.venue.__ref === "string" ? refs.get(o.venue.__ref) : isObj(o.venue) ? o.venue : null;
  const venue = str(location?.name) ?? str(venueRef?.name) ?? str(isObj(o.geo_address_info) ? o.geo_address_info.address : null) ?? "";
  const status = str(o.eventStatus) ?? str(o.status) ?? "";
  const mode = str(o.eventAttendanceMode) ?? "";
  return {
    title,
    start,
    url,
    venue,
    free: o.isAccessibleForFree === true,
    online: /Online/.test(mode) || location?.["@type"] === "VirtualLocation" || o.isOnline === true,
    closed: CLOSED_TITLE.test(title) || /Cancelled|Postponed/i.test(status) || o.isSoldOut === true,
  };
}

function timeText(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at).replace(" ", "").toLowerCase();
}

function absoluteHttps(url: string, base: string): string | null {
  try {
    // Luma lists events by slug alone.
    const full = /^[a-z0-9-]+$/i.test(url) && /lu\.ma|luma\.com/.test(base) ? new URL(`/${url}`, "https://luma.com") : new URL(url, base);
    return full.protocol === "https:" ? full.href : null;
  } catch {
    return null;
  }
}

/** Dated, in-person events a page embeds as structured data, in Mason's zone; pages without such data give none. */
export function eventsFromHtml(html: string, pageUrl: string, topic: string, timeZone: string): Event[] {
  const seen = new Set<string>();
  const out: Event[] = [];
  for (const block of jsonBlocks(html)) {
    const refs = refsOf(block);
    walk(block, (o) => {
      const raw = rawEvent(o, refs);
      if (!raw || raw.online || raw.closed) return;
      const at = new Date(raw.start);
      const url = absoluteHttps(raw.url, pageUrl);
      if (Number.isNaN(at.getTime()) || !url || seen.has(`${url}|${raw.start}`)) return;
      seen.add(`${url}|${raw.start}`);
      // A date with no time (all-day) would land on the previous evening when read as UTC midnight.
      const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw.start);
      out.push({
        title: raw.title.slice(0, MAX_TITLE),
        topic,
        date: dateOnly ? raw.start : localParts(timeZone, at).date,
        time: dateOnly ? null : timeText(at, timeZone),
        recurring: null,
        venue: raw.venue,
        url,
        cost: raw.free ? "Free" : null,
        registration: { required: isSignupHost(url), deadline: null, note: null },
      });
    });
  }
  return out;
}

/** Links from a link-in-bio page to sign-up sites, at most three. */
export function hubLinks(html: string, pageUrl: string): string[] {
  const links = new Set<string>();
  for (const m of html.matchAll(/href=["']([^"']+)["']/gi)) {
    const url = absoluteHttps(m[1].replace(/&amp;/g, "&"), pageUrl);
    if (url && isSignupHost(url)) links.add(url);
    if (links.size >= MAX_HUB_LINKS) break;
  }
  return [...links];
}

/** Reads every account page (and link-in-bio pages one step on) and returns the events found, plus pages that failed. */
export async function readAccountPages(
  accounts: Account[],
  fetchHtml: FetchHtml,
  timeZone: string,
  opts: { maxPages: number; concurrency: number },
): Promise<{ events: Event[]; failed: string[] }> {
  const queue: { url: string; topic: string; hop: number }[] = [];
  const queued = new Set<string>();
  const add = (url: string, topic: string, hop: number) => {
    if (queued.has(url) || queued.size >= opts.maxPages) return;
    queued.add(url);
    queue.push({ url, topic, hop });
  };
  for (const a of accounts) for (const p of a.pages) add(p, a.topic, 0);

  const events: Event[] = [];
  const failed: string[] = [];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const html = await fetchHtml(job.url);
      if (!html) {
        failed.push(job.url);
        continue;
      }
      events.push(...eventsFromHtml(html, job.url, job.topic, timeZone));
      if (job.hop === 0 && isLinkHub(job.url)) for (const link of hubLinks(html, job.url)) add(link, job.topic, 1);
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency }, worker));
  return { events, failed };
}
