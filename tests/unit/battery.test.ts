import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readBattery } from "@/lib/battery";

const clientWith = (data: unknown, error: unknown = null) => {
  const chain = { select: () => chain, order: () => chain, limit: () => chain, maybeSingle: async () => ({ data, error }) };
  return { from: () => chain } as unknown as SupabaseClient;
};
const NOW = new Date("2026-12-15T18:00:00Z");

describe("readBattery", () => {
  it("returns a reading from the last 3 hours", async () => {
    const b = await readBattery(clientWith({ level: 82, charging: true, created_at: "2026-12-15T17:40:00Z" }), NOW);
    expect(b).toEqual({ level: 82, charging: true, at: "2026-12-15T17:40:00Z" });
  });

  it("hides an old reading or none at all", async () => {
    expect(await readBattery(clientWith({ level: 82, charging: false, created_at: "2026-12-15T14:00:00Z" }), NOW)).toBeNull();
    expect(await readBattery(clientWith(null), NOW)).toBeNull();
  });

  it("throws a database error so the board can fall back", async () => {
    await expect(readBattery(clientWith(null, new Error("down")), NOW)).rejects.toThrow("down");
  });
});

describe("readLatestBattery", () => {
  it("returns the newest reading however old", async () => {
    const { readLatestBattery } = await import("@/lib/battery");
    expect(await readLatestBattery(clientWith({ level: 40, charging: false, created_at: "2026-12-01T10:00:00Z" }))).toEqual({ level: 40, charging: false, at: "2026-12-01T10:00:00Z" });
  });
});
