import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { PRICES, type ClaudeUsage, type ModelId } from "@/lib/ai/claude";
import { addDays } from "./dates";
import { parseEvents, type Event } from "./event";
import { WINDOW_DAYS } from "./select";
import type { Topics } from "./topics";

export const NEARBY_MODEL: ModelId = "claude-opus-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_PAUSE_RESENDS = 3;
// The weekly calls run side by side inside the 300 s event function; a slow one fails alone.
const CALL_OPTIONS = { timeout: 230_000, maxRetries: 0 } as const;

export type Kind = "weekly" | "daily";
/** Where to search: the city, or only region and country at a private place. */
export type SearchPlace = { city: string | null; region: string; country: string; timeZone: string };
export type OnCharge = (charge: { model: ModelId; usage: ClaudeUsage; purpose: string }) => Promise<void>;
export type Budget = { searches: number; fetches: number };

/** Lookups per call: weekly searches each topic group on its own; daily is one call across all groups. */
const BUDGET: Record<Kind, Budget> = {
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

export const whereText = (place: SearchPlace) => [place.city, place.region, place.country].filter(Boolean).join(", ");

function prompt(place: SearchPlace, today: string, groups: Topics, kind: Kind): string {
  const list = Object.entries(groups)
    .map(([g, items]) => `- ${g}: ${items.join(", ")}`)
    .join("\n");
  // Daily can't tell when an event was announced, so it searches the whole week and the sent list filters out what's old.
  const aim = kind === "weekly" ? "Aim for 6-10 events." : "Aim for 10-15 events spread across the groups, favoring recently posted listings.";
  return `Find in-person events in or near ${whereText(place)} from ${today} to ${addDays(today, WINDOW_DAYS)} (local time zone ${place.timeZone}).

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

/** One web-search Claude call that must answer with JSON matching `schema`; returns the parsed reply. */
export async function askClaude(
  anthropic: Anthropic,
  place: SearchPlace,
  request: { text: string; schema: Record<string, unknown>; budget: Budget; purpose: string },
  onCharge: OnCharge,
): Promise<unknown> {
  const messages: BetaMessageParam[] = [{ role: "user", content: request.text }];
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
            max_uses: request.budget.searches,
            user_location: {
              type: "approximate",
              city: place.city ?? undefined,
              region: place.region || undefined,
              country: place.country.length === 2 ? place.country : undefined,
              timezone: place.timeZone,
            },
          },
          { type: "web_fetch_20260209", name: "web_fetch", max_uses: request.budget.fetches },
        ],
        output_config: { effort: "medium", format: { type: "json_schema", schema: request.schema } },
        messages,
      },
      CALL_OPTIONS,
    )) as unknown as Reply;
    await onCharge({ model: knownModel(reply.model), usage: reply.usage, purpose: request.purpose });
    if (reply.stop_reason !== "pause_turn" || resends >= MAX_PAUSE_RESENDS) break;
    messages.push({ role: "assistant", content: reply.content } as BetaMessageParam);
  }
  if (reply.stop_reason === "refusal") throw new Error("Claude declined the search");
  const out = reply.content
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("");
  try {
    return JSON.parse(out);
  } catch {
    throw new Error(`reply was not JSON (stop: ${reply.stop_reason})`);
  }
}

// Database errors and some SDK failures are plain objects, which String() turns into "[object Object]".
export function reasonText(reason: unknown): string {
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`.slice(0, 300);
  try {
    return JSON.stringify(reason).slice(0, 300);
  } catch {
    return String(reason);
  }
}

/** Weekly: one Claude call per topic group, run together; daily: one call for all groups. Events are unchecked. */
export async function searchEvents(
  anthropic: Anthropic,
  place: SearchPlace,
  today: string,
  topics: Topics,
  kind: Kind,
  onCharge: OnCharge,
): Promise<{ events: Event[]; failed: string[] }> {
  const calls: Topics[] = kind === "weekly" ? Object.entries(topics).map(([g, items]) => ({ [g]: items })) : [topics];
  const results = await Promise.allSettled(
    calls.map((groups) =>
      askClaude(
        anthropic,
        place,
        { text: prompt(place, today, groups, kind), schema: EVENT_JSON_SCHEMA, budget: BUDGET[kind], purpose: `${kind}:${Object.keys(groups).join("+")}` },
        onCharge,
      ),
    ),
  );
  const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`search ${Object.keys(calls[i]).join(", ")}: ${reasonText(r.reason)}`] : []));
  const replies = results.flatMap((r) => (r.status === "fulfilled" ? [(r.value as { events?: unknown }).events] : []));
  return { events: parseEvents(replies.flatMap((e) => (Array.isArray(e) ? e : []))), failed };
}
