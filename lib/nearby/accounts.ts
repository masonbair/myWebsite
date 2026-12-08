import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { daysBetween } from "./dates";
import type { Account } from "./pages";
import { askClaude, reasonText, whereText, type OnCharge, type SearchPlace } from "./search";
import type { Topics } from "./topics";

// Groups and their pages change slowly, so a city's list is found again only after a month.
export const REFRESH_DAYS = 30;
const MAX_PER_GROUP = 12;
const MAX_PAGES = 4;
const BUDGET = { searches: 6, fetches: 4 };

export const accountsKey = (area: string) => `nearby:accounts:${area.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
export type SavedAccounts = { area: string; foundOn: string; accounts: Account[] };

const https = z.string().regex(/^https:\/\/\S+$/).max(500);
const accountSchema = z.object({
  name: z.string().min(1).max(120),
  pages: z.array(https).min(1).max(MAX_PAGES),
  instagram: z
    .string()
    .regex(/^[A-Za-z0-9._]{1,30}$/)
    .nullable(),
});

const ACCOUNTS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["accounts"],
  properties: {
    accounts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "pages", "instagram"],
        properties: {
          name: { type: "string" },
          pages: { type: "array", items: { type: "string" }, description: "https pages that list this group's dated events" },
          instagram: { type: ["string", "null"], description: "Instagram handle without @, if shown on its pages" },
        },
      },
    },
  },
};

function prompt(place: SearchPlace, group: string, phrases: string[]): string {
  return `List local groups, clubs and event listings in or near ${whereText(place)} for: ${phrases.join(", ")}.

For each, give the pages where it posts dated upcoming events: its Meetup group page, Eventbrite organizer page, Luma calendar, Heylo or Partiful page, Linktree or other link-in-bio page, or its own events page.
Also include city-wide listing pages for these topics when they exist: AllEvents, Eventbrite and Meetup city pages, Dice, Fever, Resident Advisor (social and music nights only), the local council or library events page, and university event pages.

Rules:
- Only pages you actually found. Never guess a URL.
- Skip groups that only post on Instagram, WhatsApp or Strava, since those pages can't be read.
- Give the Instagram handle only if a page you read shows it.
- At most ${MAX_PER_GROUP} entries for "${group}".`;
}

/** Finds local groups and listing pages per topic group with one Claude call each, run together. */
export async function findAccounts(
  anthropic: Anthropic,
  place: SearchPlace,
  topics: Topics,
  onCharge: OnCharge,
): Promise<{ accounts: Account[]; failed: string[] }> {
  const groups = Object.entries(topics);
  const results = await Promise.allSettled(
    groups.map(([group, phrases]) =>
      askClaude(anthropic, place, { text: prompt(place, group, phrases), schema: ACCOUNTS_JSON_SCHEMA, budget: BUDGET, purpose: `accounts:${group}` }, onCharge),
    ),
  );
  const accounts: Account[] = [];
  const failed: string[] = [];
  results.forEach((r, i) => {
    const group = groups[i][0];
    if (r.status === "rejected") return failed.push(`accounts ${group}: ${reasonText(r.reason)}`);
    const list = (r.value as { accounts?: unknown }).accounts;
    for (const raw of Array.isArray(list) ? list.slice(0, MAX_PER_GROUP) : []) {
      const parsed = accountSchema.safeParse(raw);
      if (parsed.success) accounts.push({ ...parsed.data, topic: group });
    }
  });
  return { accounts, failed };
}

/** True when there is no saved list for this area, or it is a month old. */
export function needsRefresh(saved: SavedAccounts | null, area: string, today: string): boolean {
  return !saved || saved.area !== area || daysBetween(saved.foundOn, today) >= REFRESH_DAYS;
}

/** A stored list when it has the expected shape, otherwise null. */
export function parseSaved(raw: unknown): SavedAccounts | null {
  const r = raw as Partial<SavedAccounts> | null;
  if (!r || typeof r.area !== "string" || typeof r.foundOn !== "string" || !Array.isArray(r.accounts)) return null;
  const accounts = r.accounts.flatMap((a) => {
    const parsed = accountSchema.extend({ topic: z.string() }).safeParse(a);
    return parsed.success ? [parsed.data] : [];
  });
  return { area: r.area, foundOn: r.foundOn, accounts };
}
