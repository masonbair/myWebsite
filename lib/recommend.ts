import { z } from "zod";
import { NAME_MAX, TEXT_MAX } from "./recommend-limits";

export const RECOMMEND_LABEL = "recommendation";
const MAX_BODY = 4096;
const TITLE_MAX = 80;
// A global cap, not per visitor: it keeps a spammer from flooding the inbox and email, at the cost of blocking everyone for the rest of the hour.
export const RATE_LIMIT = { max: 20, windowMinutes: 60 };

export type Recommendation = { text: string; name: string };

export type RecommendStore = {
  countSince(since: Date): Promise<number>;
  /** Saves to the hub inbox and returns the item's link. */
  save(r: Recommendation): Promise<string>;
};

export type Alert = (r: Recommendation, itemUrl: string) => Promise<void>;

const schema = z.object({
  text: z.string().trim().min(3).max(TEXT_MAX),
  name: z.string().trim().max(NAME_MAX).optional().default(""),
  // Hidden field that people never see; bots fill in every input.
  website: z.string().optional().default(""),
});

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export function itemTitle(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= TITLE_MAX ? line : `${line.slice(0, TITLE_MAX - 1).trimEnd()}…`;
}

export function itemDescription({ text, name }: Recommendation): string {
  return `${text}\n\nFrom: ${name || "someone (no name given)"}`;
}

/** POST handler for the site's recommendation bubble. Alerts run after saving; a failed alert is logged, not shown to the sender. */
export function createRecommendHandler(deps: { store: RecommendStore | null; alerts: Alert[]; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());
  return async function POST(req: Request): Promise<Response> {
    if (!deps.store) return json({ error: "unavailable" }, 503);
    const raw = await req.text().catch(() => "");
    if (raw.length > MAX_BODY) return json({ error: "too_big" }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "bad_request" }, 400);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) return json({ error: "bad_request" }, 400);
    if (parsed.data.website) return json({ ok: true }, 201);
    const rec = { text: parsed.data.text, name: parsed.data.name };
    try {
      const since = new Date(now().getTime() - RATE_LIMIT.windowMinutes * 60_000);
      if ((await deps.store.countSince(since)) >= RATE_LIMIT.max) return json({ error: "rate_limited" }, 429);
      const url = await deps.store.save(rec);
      const results = await Promise.allSettled(deps.alerts.map((alert) => alert(rec, url)));
      for (const r of results) if (r.status === "rejected") console.error("recommend alert failed", r.reason);
      return json({ ok: true }, 201);
    } catch (err) {
      console.error("recommend save failed", err);
      return json({ error: "server_error" }, 500);
    }
  };
}

/** Sends Mason a plain-text email through Resend. */
export function emailAlert(opts: { apiKey: string; from: string; to: string; fetchFn?: typeof fetch }): Alert {
  const fetchFn = opts.fetchFn ?? fetch;
  return async (rec, itemUrl) => {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: opts.from,
        to: [opts.to],
        subject: `New recommendation: ${itemTitle(rec.text)}`,
        text: `You just got a new recommendation. Go check it out.\n\n${itemDescription(rec)}\n\n${itemUrl}`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text().catch(() => "")}`);
  };
}
