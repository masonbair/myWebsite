import { describe, expect, it, vi } from "vitest";
import { RATE_LIMIT, createRecommendHandler, emailAlert, itemTitle, type Recommendation, type RecommendStore } from "@/lib/recommend";

function fakeStore(existing = 0) {
  const saved: Recommendation[] = [];
  const store: RecommendStore = {
    countSince: async () => existing + saved.length,
    save: async (r) => {
      saved.push(r);
      return "https://masonbair.com/hub/item/abc";
    },
  };
  return { store, saved };
}

const post = (body: unknown) =>
  new Request("http://localhost/api/recommend", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("recommend handler", () => {
  it("saves a recommendation and runs every alert", async () => {
    const { store, saved } = fakeStore();
    const alert = vi.fn(async () => {});
    const res = await createRecommendHandler({ store, alerts: [alert, alert] })(post({ text: "  Hike the Dolomites ", name: "Sam" }));
    expect(res.status).toBe(201);
    expect(saved).toEqual([{ text: "Hike the Dolomites", name: "Sam" }]);
    expect(alert).toHaveBeenCalledTimes(2);
    expect(alert).toHaveBeenCalledWith(saved[0], "https://masonbair.com/hub/item/abc");
  });

  it("still succeeds when an alert fails", async () => {
    const { store, saved } = fakeStore();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await createRecommendHandler({ store, alerts: [async () => Promise.reject(new Error("down"))] })(post({ text: "Visit Kyoto" }));
    expect(res.status).toBe(201);
    expect(saved).toHaveLength(1);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("pretends to accept a filled honeypot but saves nothing", async () => {
    const { store, saved } = fakeStore();
    const res = await createRecommendHandler({ store, alerts: [] })(post({ text: "Buy pills", website: "spam.example" }));
    expect(res.status).toBe(201);
    expect(saved).toHaveLength(0);
  });

  it.each([
    ["empty text", { text: "  " }],
    ["too long text", { text: "x".repeat(1001) }],
    ["too long name", { text: "Go to Lisbon", name: "n".repeat(61) }],
    ["not JSON", "nope"],
  ])("rejects %s", async (_label, body) => {
    const { store, saved } = fakeStore();
    const res = await createRecommendHandler({ store, alerts: [] })(post(body));
    expect(res.status).toBe(400);
    expect(saved).toHaveLength(0);
  });

  it("stops at the hourly cap", async () => {
    const { store, saved } = fakeStore(RATE_LIMIT.max);
    const res = await createRecommendHandler({ store, alerts: [] })(post({ text: "Try surfing" }));
    expect(res.status).toBe(429);
    expect(saved).toHaveLength(0);
  });

  it("returns 503 without a database", async () => {
    const res = await createRecommendHandler({ store: null, alerts: [] })(post({ text: "Try surfing" }));
    expect(res.status).toBe(503);
  });
});

describe("itemTitle", () => {
  it("flattens lines and shortens long text", () => {
    expect(itemTitle("Go\n\nto   Peru")).toBe("Go to Peru");
    const long = itemTitle("word ".repeat(40));
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("emailAlert", () => {
  it("sends a plain-text email through Resend", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    await emailAlert({ apiKey: "k", from: "a@b.c", to: "me@x.y", fetchFn })({ text: "See Iceland", name: "" }, "https://u");
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ from: "a@b.c", to: ["me@x.y"], subject: "New recommendation: See Iceland" });
    expect(body.text).toContain("someone (no name given)");
    expect(body.text).toContain("https://u");
  });

  it("throws when Resend refuses", async () => {
    const fetchFn = vi.fn(async () => new Response("nope", { status: 403 }));
    await expect(emailAlert({ apiKey: "k", from: "a", to: "b", fetchFn })({ text: "x", name: "" }, "u")).rejects.toThrow("resend 403");
  });
});
