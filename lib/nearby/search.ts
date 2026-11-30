import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { PRICES, type ClaudeUsage, type ModelId } from "@/lib/ai/claude";
import { addDays } from "./dates";
import { parseEvents, type Event } from "./event";
import { keepEventPages, WINDOW_DAYS } from "./select";
import type { Topics } from "./topics";

export const NEARBY_MODEL: ModelId = "claude-opus-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_PAUSE_RESENDS = 3;
// The four weekly calls run side by side inside the 300 s event function; a slow one fails alone.
const CALL_OPTIONS = { timeout: 230_000, maxRetries: 0 } as const;
const LINK_TIMEOUT_MS = 8000;

export type Kind = "weekly" | "daily";
/** Where to search: the city, or only region and country at a private place. */
export type SearchPlace = { city: string | null; region: string; country: string; timeZone: string };
export type OnCharge = (charge: { model: ModelId; usage: ClaudeUsage; purpose: string }) => Promise<void>;

/** Lookups per call: weekly searches each topic group on its own; daily is one call across all groups. */
const BUDGET: Record<Kind, { searches: number; fetches: number }> = {
  weekly: { searches: 8, fetches: 6 },
  daily: { searches: 8, fetches: 6 },
};

const nullable = (type: string, description?: string) => ({ type: [type, "null"], ...(description ? { description } : {}) });

const EVENT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["events"],
  properties: {
    events: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "topic", "date", "time", "recurring", "venue", "url", "cost", "registration"],
        properties: {
          title: { type: "string" },
          topic: { type: "string", description: "One of the topic group names given" },
          date: { type: "string", description: "YYYY-MM-DD of the next occurrence in the window" },
          time: nullable("string", "Local start time like 7:00pm"),
          recurring: nullable("string", "Like 'every Tuesday 7pm' for repeating events; null for one-offs"),
          venue: { type: "string", description: "Venue and neighborhood" },
          url: { type: "string", description: "The event's own page, found in search" },
          cost: nullable("string"),
          registration: {
            type: "object",
            additionalProperties: false,
            required: ["required", "deadline", "note"],
            properties: {
              required: { type: "boolean", description: "True if you must RSVP, register or buy a ticket ahead" },
              deadline: nullable("string", "YYYY-MM-DD registration closes, if stated"),
              note: nullable("string", "Short note like 'waitlist only' or 'limited to 20'"),
            },
          },
        },
      },
    },
  },
};

function prompt(place: SearchPlace, today: string, groups: Topics, kind: Kind): string {
  const where = [place.city, place.region, place.country].filter(Boolean).join(", ");
  const list = Object.entries(groups)
    .map(([g, items]) => `- ${g}: ${items.join(", ")}`)
    .join("\n");
  // Daily can't tell when an event was announced, so it searches the whole week and the sent list filters out what's old.
  const aim = kind === "weekly" ? "Aim for 6-10 events." : "Aim for 10-15 events spread across the groups, favoring recently posted listings.";
  return `Find in-person events in or near ${where} from ${today} to ${addDays(today, WINDOW_DAYS)} (local time zone ${place.timeZone}).

Topics (use the group name as "topic"):
${list}

Search Luma (luma.com / lu.ma), Meetup, Eventbrite, Partiful, local gyms, studios, climbing gyms, run clubs and community calendars. ${aim}

Rules:
- Only events whose own page you actually found. Never guess a URL or invent an event.
- "url" must be that one event's own page (a Luma, Eventbrite or Meetup event page, or a club's own schedule page for a repeating event). Never a search results page, category page, organizer list or blog article.
- When search lands on a list, calendar or article page, open it with web_fetch and take each event's own link from it.
- Use the page's real date. Skip anything outside the window, online-only, or sold out.
- For weekly or regular events (run clubs, yoga classes), set "recurring" and give the next date in the window.
- Set registration.required when an RSVP, sign-up or ticket is needed ahead, and the deadline if the page says one.
- Prefer community events and free or cheap ones over big ticketed shows.`;
}

type Reply = { model?: string; stop_reason?: string | null; content: { type: string; text?: string }[]; usage: ClaudeUsage };
const knownModel = (model: string | undefined): ModelId => (model && Object.hasOwn(PRICES, model) ? (model as ModelId) : NEARBY_MODEL);

// Each paid call is logged the moment it returns, so a run that fails later still counts toward the monthly cap.
async function callClaude(anthropic: Anthropic, place: SearchPlace, text: string, kind: Kind, purpose: string, onCharge: OnCharge): Promise<unknown[]> {
  const messages: BetaMessageParam[] = [{ role: "user", content: text }];
  const budget = BUDGET[kind];
  let reply: Reply;
  for (let resends = 0; ; resends += 1) {
    reply = (await anthropic.beta.messages.create(
      {
        model: NEARBY_MODEL,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        // Each lookup step re-reads the earlier results; caching bills those re-reads at a twentieth of the price.
        cache_control: { type: "ephemeral" },
        tools: [
          {
            type: "web_search_20260209",
            name: "web_search",
            max_uses: budget.searches,
            user_location: {
              type: "approximate",
              city: place.city ?? undefined,
              region: place.region || undefined,
              country: place.country.length === 2 ? place.country : undefined,
              timezone: place.timeZone,
            },
          },
          { type: "web_fetch_20260209", name: "web_fetch", max_uses: budget.fetches },
        ],
        output_config: { effort: "medium", format: { type: "json_schema", schema: EVENT_JSON_SCHEMA } },
        messages,
      },
      CALL_OPTIONS,
    )) as unknown as Reply;
    await onCharge({ model: knownModel(reply.model), usage: reply.usage, purpose });
    if (reply.stop_reason !== "pause_turn" || resends >= MAX_PAUSE_RESENDS) break;
    messages.push({ role: "assistant", content: reply.content } as BetaMessageParam);
  }
  if (reply.stop_reason === "refusal") throw new Error("Claude declined the search");
  const out = reply.content
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("");
  let events: unknown;
  try {
    events = (JSON.parse(out) as { events?: unknown }).events;
  } catch {
    throw new Error(`reply was not JSON (stop: ${reply.stop_reason})`);
  }
  return Array.isArray(events) ? events : [];
}

// Meetup and Eventbrite often answer bots with 403 or 429, so only a clear "not found" or no answer counts as dead.
async function linkOpens(url: string, fetchFn: typeof fetch): Promise<boolean> {
  try {
    const res = await fetchFn(url, { redirect: "follow", signal: AbortSignal.timeout(LINK_TIMEOUT_MS), headers: { "user-agent": "Mozilla/5.0 masonbair.com nearby events" } });
    return res.status !== 404 && res.status !== 410;
  } catch {
    return false;
  }
}

// Database errors and some SDK failures are plain objects, which String() turns into "[object Object]".
function reasonText(reason: unknown): string {
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`.slice(0, 300);
  try {
    return JSON.stringify(reason).slice(0, 300);
  } catch {
    return String(reason);
  }
}

export type FindResult = { events: Event[]; dropped: string[]; failed: string[] };

/** Weekly: one Claude call per topic group, run together; daily: one call for all groups. Keeps events whose own page opens. */
export async function findEvents(
  anthropic: Anthropic,
  place: SearchPlace,
  today: string,
  topics: Topics,
  kind: Kind,
  onCharge: OnCharge,
  fetchFn: typeof fetch,
): Promise<FindResult> {
  const calls: Topics[] = kind === "weekly" ? Object.entries(topics).map(([g, items]) => ({ [g]: items })) : [topics];
  const results = await Promise.allSettled(
    calls.map((groups) => callClaude(anthropic, place, prompt(place, today, groups, kind), kind, `${kind}:${Object.keys(groups).join("+")}`, onCharge)),
  );
  const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`${Object.keys(calls[i]).join(", ")}: ${reasonText(r.reason)}`] : []));
  if (failed.length === calls.length) throw new Error(`every search failed: ${failed.join("; ")}`);
  const all = parseEvents(results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])));
  const pages = keepEventPages(all);
  const alive = await Promise.all(pages.map((e) => linkOpens(e.url, fetchFn)));
  return {
    events: pages.filter((_, i) => alive[i]),
    dropped: [...all.filter((e) => !pages.includes(e)).map((e) => `listing page: ${e.url}`), ...pages.filter((_, i) => !alive[i]).map((e) => `dead: ${e.url}`)],
    failed,
  };
}
