import { revalidatePath } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireOwner } from "@/lib/auth/require-owner";

const cleared: (string | null)[] = [];
let origin: string | null = null;
const handleReport = vi.fn(async (_deps: { push: unknown }, _report: unknown) => ({ queued: false }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "masonbair.com", ...(origin ? { origin } : {}) }) }));
vi.mock("@/lib/auth/require-owner", () => ({ requireOwner: vi.fn(async () => ({ userId: "owner" })) }));
vi.mock("@/lib/supabase/server", () => ({ serviceClient: vi.fn(() => ({})) }));
vi.mock("@/lib/ai/claude", () => ({ anthropicClient: () => null, PRICES: {}, recordUsage: vi.fn() }));
vi.mock("@/lib/hub/sessions", async (original) => ({
  ...(await original<typeof import("@/lib/hub/sessions")>()),
  handleReport,
  supabaseSessionStore: () => ({}),
  clearSessions: vi.fn(async (_client: unknown, id: string | null) => {
    cleared.push(id);
  }),
}));

const { clearSessionAction } = await import("@/app/hub/sessions-actions");
const { POST } = await import("@/app/api/hub/sessions/route");

const TOKEN = "t".repeat(40);
const post = (body: string, auth: string | null = `Bearer ${TOKEN}`, extra: Record<string, string> = {}) =>
  POST(new Request("https://masonbair.com/api/hub/sessions", { method: "POST", body, headers: { ...(auth ? { authorization: auth } : {}), ...extra } }));

describe("POST /api/hub/sessions", () => {
  beforeEach(() => {
    vi.stubEnv("HUB_AGENT_TOKEN", TOKEN);
    handleReport.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses a missing or wrong token before reading the report", async () => {
    expect((await post('{"event":"prompt","sessionId":"a"}', null)).status).toBe(401);
    expect((await post('{"event":"prompt","sessionId":"a"}', "Bearer nope")).status).toBe(401);
    expect(handleReport).not.toHaveBeenCalled();
  });

  it("answers 503 when the token is not configured, so an empty token never matches", async () => {
    vi.stubEnv("HUB_AGENT_TOKEN", "");
    expect((await post('{"event":"prompt","sessionId":"a"}', "Bearer ")).status).toBe(503);
  });

  it("refuses bodies over 1 MB, bad JSON, odd session ids and oversized text", async () => {
    expect((await post("x".repeat(1_100_000))).status).toBe(413);
    expect((await post("not json")).status).toBe(400);
    expect((await post('{"event":"prompt","sessionId":"../x"}')).status).toBe(400);
    const huge = JSON.stringify({ event: "stop", sessionId: "a", project: "p", reply: "x".repeat(20_001) });
    expect((await post(huge)).status).toBe(400);
    expect(handleReport).not.toHaveBeenCalled();
  });

  it("passes a push only when NTFY_TOPIC is set", async () => {
    await post('{"event":"prompt","sessionId":"a"}');
    expect(handleReport.mock.calls[0][0]).toMatchObject({ push: null });
    vi.stubEnv("NTFY_TOPIC", "topic");
    await post('{"event":"prompt","sessionId":"a"}');
    expect(typeof handleReport.mock.calls[1][0].push).toBe("function");
  });
});

describe("clearSessionAction", () => {
  beforeEach(() => {
    cleared.length = 0;
    origin = null;
    vi.mocked(requireOwner).mockClear();
    vi.mocked(revalidatePath).mockClear();
  });

  it("clears one session or all of them for the owner", async () => {
    expect(await clearSessionAction("abc-123")).toEqual({ ok: true });
    expect(await clearSessionAction(null)).toEqual({ ok: true });
    expect(cleared).toEqual(["abc-123", null]);
    expect(requireOwner).toHaveBeenCalledTimes(2);
    expect(revalidatePath).toHaveBeenCalledWith("/hub/sessions");
  });

  it("refuses odd ids and other sites", async () => {
    expect(await clearSessionAction("../x")).toEqual({ ok: false, error: "Bad request." });
    expect(await clearSessionAction(5 as unknown as string)).toEqual({ ok: false, error: "Bad request." });
    origin = "https://evil.example";
    expect(await clearSessionAction("abc")).toEqual({ ok: false, error: "Bad request." });
    expect(cleared).toEqual([]);
  });

  it("writes nothing when the owner check fails", async () => {
    vi.mocked(requireOwner).mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));
    await expect(clearSessionAction("abc")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(cleared).toEqual([]);
  });
});
