import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { monthSpend, recordUsage } from "@/lib/ai/claude";
import { masonTimeZone } from "@/lib/hub/events";
import { readNowRows } from "@/lib/now";
import { parseEvents, type Event } from "./event";
import type { NearbyStore, RunRow } from "./job";
import type { Seen } from "./select";

function check<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data;
}

/** NearbyStore over Supabase (service role). */
export function supabaseNearbyStore(client: SupabaseClient): NearbyStore {
  return {
    async place() {
      const p = (await readNowRows(client)).place;
      return p ? { city: p.city, region: p.region, country: p.country, private: p.private } : null;
    },
    timeZone: (now) => masonTimeZone(client, now),
    async getState(key) {
      const row = check(await client.from("hub_state").select("value").eq("key", key).maybeSingle());
      return row?.value ?? null;
    },
    async setState(key, value) {
      check(await client.from("hub_state").upsert({ key, value, updated_at: new Date().toISOString() }));
    },
    async sent(area) {
      const rows = check(await client.from("nearby_sent").select("key, area, sent_on, deadline_warned").eq("area", area)) ?? [];
      return Object.fromEntries(rows.map((r) => [r.key, { city: r.area, sentOn: r.sent_on, deadlineWarned: r.deadline_warned }]));
    },
    async saveSent(seen: Seen) {
      const rows = Object.entries(seen).map(([key, s]) => ({ key, area: s.city, sent_on: s.sentOn, deadline_warned: s.deadlineWarned ?? false }));
      if (rows.length) check(await client.from("nearby_sent").upsert(rows));
    },
    async saveRun(run: RunRow) {
      check(
        await client.from("nearby_runs").insert({
          kind: run.kind,
          local_date: run.localDate,
          area: run.area,
          private: run.private,
          events: run.events,
          picked: run.picked,
          pinged: run.pinged,
          cost_usd: Math.round(run.costUsd * 1e6) / 1e6,
        }),
      );
    },
    spend: async (now) => (await monthSpend(client, "nearby", now)).thisMonth,
    recordUsage: (row) => recordUsage(client, { feature: "nearby", model: row.model, itemId: null, purpose: row.purpose, usage: row.usage }),
  };
}

export type NearbyRun = { kind: "weekly" | "daily"; localDate: string; area: string; private: boolean; picked: Event[]; ranAt: string };

/** Runs since the newest weekly one (that one included), newest first; Mason's session or the service role. */
export async function readRecentRuns(client: SupabaseClient, limit = 8): Promise<NearbyRun[]> {
  const rows = check(
    await client.from("nearby_runs").select("kind, local_date, area, private, picked, ran_at").order("ran_at", { ascending: false }).limit(limit),
  ) ?? [];
  const runs: NearbyRun[] = [];
  for (const r of rows) {
    runs.push({ kind: r.kind, localDate: r.local_date, area: r.area, private: r.private, picked: parseEvents(r.picked), ranAt: r.ran_at });
    if (r.kind === "weekly") break;
  }
  return runs;
}
