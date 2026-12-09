import { addDays, daysBetween } from "./dates";
import type { Event } from "./event";

export const WINDOW_DAYS = 7;
export const DEADLINE_SOON_DAYS = 2;

/** What earlier runs sent, keyed by eventKey. */
export type Seen = Record<string, { city: string; sentOn: string; deadlineWarned?: boolean }>;

const normUrl = (url: string) => {
  const u = new URL(url);
  return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
};
const normText = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// A repeating event gets a new page or date every week, so it is matched by city and name instead.
export const eventKey = (e: Event, city: string) =>
  e.recurring ? `r|${normText(city)}|${normText(e.title)}` : `${normUrl(e.url)}|${e.date}`;

// The same event often comes back from another source with a new link or a reworded name, so it is remembered under each.
const sentKeys = (e: Event, city: string) => [
  ...new Set([eventKey(e, city), `${normUrl(e.url)}|${e.date}`, `t|${normText(city)}|${normText(e.title)}|${e.date}`]),
];
const sentBefore = (seen: Seen, e: Event, city: string) => sentKeys(e, city).map((k) => seen[k]).find(Boolean);

// Search, category, organizer and article pages list many events, so they aren't a link to "this" event.
const LISTING_PAGE = [
  /eventbrite\.[a-z.]+\/(d|o|b)\//,
  /meetup\.com\/(find|topics|cities)\b/,
  /meetup\.com\/[^/]+\/?$/,
  /\/(blog|articles?|news|practice|guides?)\//,
  /\/(events|calendar)\/?$/,
  /\/(classes|cooking-classes|classes-and-events)(\/[a-z-]+)?\/?$/,
];
export const isListingPage = (url: string) => {
  const u = new URL(url);
  return LISTING_PAGE.some((re) => re.test(`${u.hostname}${u.pathname}`.toLowerCase()));
};

export const keepEventPages = (events: Event[]) => events.filter((e) => !isListingPage(e.url));

const inWindow = (e: Event, today: string) => e.date >= today && e.date <= addDays(today, WINDOW_DAYS);

export const deadlineSoon = (e: Event, today: string) => {
  const d = e.registration.deadline;
  return d !== null && d >= today && daysBetween(today, d) <= DEADLINE_SOON_DAYS;
};

/** Registration deadlines first (soonest first), then by date. */
export function byUrgency(a: Event, b: Event): number {
  const da = a.registration.deadline ?? "9999";
  const db = b.registration.deadline ?? "9999";
  return da.localeCompare(db) || a.date.localeCompare(b.date) || a.title.localeCompare(b.title);
}

const words = (s: string) => new Set(normText(s).split(" ").filter((w) => w.length >= 4));
const overlap = (a: string, b: string) => {
  const wa = words(a);
  const wb = words(b);
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared / Math.max(1, Math.min(wa.size, wb.size));
};
const sameTime = (a: Event, b: Event) => a.date === b.date && !!a.time && a.time.replace(/\s/g, "").toLowerCase() === b.time?.replace(/\s/g, "").toLowerCase();

// The same event often has two listings with different URLs and venue spellings; venue words alone ("Santa Monica") are too common to count.
const sameEvent = (a: Event, b: Event) => !a.recurring && !b.recurring && sameTime(a, b) && overlap(a.title, b.title) >= 0.5;

function dedupe(events: Event[], city: string): Event[] {
  const out = new Map<string, Event>();
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    if ([...out.values()].some((kept) => sameEvent(kept, e))) continue;
    const k = eventKey(e, city);
    const prev = out.get(k);
    if (!prev || e.date < prev.date) out.set(k, e);
  }
  return [...out.values()];
}

/** The Sunday list: this week's one-off events, plus repeating ones not yet shown in this city. */
export function pickWeekly(events: Event[], seen: Seen, city: string, today: string): Event[] {
  return dedupe(events, city)
    .filter((e) => inWindow(e, today) && !(e.recurring && seen[eventKey(e, city)]))
    .sort(byUrgency);
}

/** A weekday ping: only events never sent before, or a deadline within two days that hasn't been warned about. */
export function pickDaily(events: Event[], seen: Seen, city: string, today: string): Event[] {
  return dedupe(events, city)
    .filter((e) => {
      if (!inWindow(e, today)) return false;
      const prev = sentBefore(seen, e, city);
      return !prev || (deadlineSoon(e, today) && !prev.deadlineWarned);
    })
    .sort(byUrgency);
}

export const WEEKLY_PER_TOPIC = 8;
export const DAILY_PER_TOPIC = 4;
export const DAILY_MAX = 10;

// A Meetup group's events share /group-name/; elsewhere each event page counts as its own group.
function groupOf(e: Event): string {
  const u = new URL(e.url);
  return u.hostname.endsWith("meetup.com") ? `meetup/${u.pathname.split("/").filter(Boolean)[0] ?? ""}` : `${u.hostname}${u.pathname}`;
}

/** At most `perTopic` per topic and `total` overall, one event per group in turn so a busy club can't fill the list; order is kept. */
export function capPicks(events: Event[], perTopic: number, total = Number.POSITIVE_INFINITY): Event[] {
  const byTopic = new Map<string, Map<string, Event[]>>();
  for (const e of events) {
    const groups = byTopic.get(e.topic) ?? new Map<string, Event[]>();
    byTopic.set(e.topic, groups);
    const g = groupOf(e);
    groups.set(g, [...(groups.get(g) ?? []), e]);
  }
  const keep = new Set<Event>();
  for (const groups of byTopic.values()) {
    const queues = [...groups.values()];
    let taken = 0;
    for (let round = 0; taken < perTopic && queues.some((q) => q.length > round); round++) {
      for (const q of queues) {
        if (taken >= perTopic) break;
        if (q[round]) {
          keep.add(q[round]);
          taken++;
        }
      }
    }
  }
  return events.filter((e) => keep.has(e)).slice(0, total);
}

/** Returns a new Seen with these events recorded as sent today. */
export function markSent(seen: Seen, events: Event[], city: string, today: string): Seen {
  const next = { ...seen };
  for (const e of events) {
    const prev = sentBefore(next, e, city);
    const row = { city, sentOn: prev?.sentOn ?? today, deadlineWarned: prev?.deadlineWarned || deadlineSoon(e, today) };
    for (const k of sentKeys(e, city)) next[k] = row;
  }
  return next;
}
