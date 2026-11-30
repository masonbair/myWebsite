import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { clearSessions, supabaseSessionStore } = await import("@/lib/hub/sessions");

// Same gate as store.integration.test.ts: HUB_TEST_DB_URL=1 plus the local API URL and keys from `supabase status -o env`.
const enabled = Boolean(process.env.HUB_TEST_DB_URL);
const apiUrl = process.env.HUB_TEST_SUPABASE_URL ?? "";
const serviceKey = process.env.HUB_TEST_SERVICE_KEY ?? "";
const anonKey = process.env.HUB_TEST_ANON_KEY ?? "";
if (enabled && !/^(127\.0\.0\.1|localhost)$/.test(new URL(apiUrl || "http://invalid").hostname)) {
  throw new Error("HUB_TEST_SUPABASE_URL must be a local Supabase (127.0.0.1 or localhost)");
}

describe.skipIf(!enabled)("session queue against local Supabase", () => {
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const db = () => createClient(apiUrl, serviceKey, options);
  const row = (sessionId: string) => ({ sessionId, project: "it", branch: null, state: "done" as const, line: "Finished." });

  it("lands once, stays put on a later turn, and lands again after it is cleared or closed", async () => {
    const id = `it-${randomUUID()}`;
    const store = supabaseSessionStore(db());
    expect(await store.queue(row(id))).toBe(true);
    expect(await store.queue(row(id))).toBe(false);
    await clearSessions(db(), id);
    expect(await store.queue(row(id))).toBe(true);
    await store.end(id);
    expect(await store.queue(row(id))).toBe(true);
  });

  it("clear all takes every row off the page", async () => {
    const ids = [`it-${randomUUID()}`, `it-${randomUUID()}`];
    const store = supabaseSessionStore(db());
    for (const id of ids) await store.queue(row(id));
    await clearSessions(db(), null);
    const { data } = await db().from("claude_sessions").select("state").in("session_id", ids);
    expect(data).toEqual([{ state: "cleared" }, { state: "cleared" }]);
  });

  it("refuses writes from a signed-out visitor", async () => {
    const id = `it-${randomUUID()}`;
    await supabaseSessionStore(db()).queue(row(id));
    await createClient(apiUrl, anonKey, options).from("claude_sessions").update({ state: "cleared" }).eq("session_id", id);
    const { data } = await db().from("claude_sessions").select("state").eq("session_id", id).single();
    expect(data).toEqual({ state: "done" });
  });
});
