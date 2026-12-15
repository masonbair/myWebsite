import type { SupabaseClient } from "@supabase/supabase-js";

// The phone sends about every 15 minutes when Android lets it; past this, the number would mislead.
const FRESH_MS = 3 * 60 * 60_000;

export type PhoneBattery = { level: number; charging: boolean; at: string };

/** The newest battery reading from the phone, however old; null when it never sent one. */
export async function readLatestBattery(client: SupabaseClient): Promise<PhoneBattery | null> {
  const { data, error } = await client
    .from("now_battery")
    .select("level, charging, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle<{ level: number; charging: boolean; created_at: string }>();
  if (error) throw error;
  return data ? { level: data.level, charging: data.charging, at: data.created_at } : null;
}

/** True while a reading is recent enough for the site to show. */
export function isFresh(battery: PhoneBattery, now = new Date()): boolean {
  return now.getTime() - Date.parse(battery.at) <= FRESH_MS;
}

/** The newest battery reading from the phone, or null when there is none from the last 3 hours. */
export async function readBattery(client: SupabaseClient, now = new Date()): Promise<PhoneBattery | null> {
  const latest = await readLatestBattery(client);
  return latest && isFresh(latest, now) ? latest : null;
}
