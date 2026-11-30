import { describe, expect, it } from "vitest";
import { clientIp, createLeaderboardHandlers, hashIp, issueToken, maxPlausibleScore, type LeaderboardStore } from "@/lib/leaderboard-server";

type Row = { name: string; score: number; ip_hash: string; created_at: number; session?: string };

function fakeStore(rows: Row[] = []) {
  let clock = Date.parse("2026-11-04T12:00:00Z");
  const store: LeaderboardStore = {
    async top(limit) {
      return [...rows]
        .sort((a, b) => b.score - a.score || a.created_at - b.created_at)
        .slice(0, limit)
        .map(({ name, score }) => ({ name, score }));
    },
    async countSince(ipHash, since) {
      return rows.filter((r) => r.ip_hash === ipHash && r.created_at >= since.getTime()).length;
    },
    async sessionScore(session) {
      return rows.find((r) => r.session === session)?.score ?? null;
    },
    async save(row) {
      const same = rows.find((r) => r.session === row.session);
      if (same) Object.assign(same, { name: row.name, score: row.score });
      else rows.push({ ...row, created_at: clock });
    },
  };
  return {
    store,
    rows,
    now: () => new Date(clock),
    advance: (minutes: number) => void (clock += minutes * 60_000),
  };
}

const post = (body: unknown, ip = "1.2.3.4") =>
  new Request("http://localhost/api/leaderboard", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1` },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

function setup(rows?: Row[]) {
  const fake = fakeStore(rows);
  const handlers = createLeaderboardHandlers({ store: fake.store, salt: "test-salt", now: fake.now });
  /** Starts a game and returns its token. */
  const start = async () => ((await (await handlers.start()).json()) as { token: string }).token;
  /** A token for a game started `minutes` ago, so scores up to that pace are plausible. */
  const played = async (minutes = 1) => {
    const token = await start();
    fake.advance(minutes);
    return token;
  };
  return { ...fake, ...handlers, start, played };
}

describe("POST /api/leaderboard", () => {
  it("saves a valid score and returns the new top list", async () => {
    const { POST, rows, played } = setup();
    const res = await POST(post({ name: "  Mason   B ", score: 12, token: await played() }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ entries: [{ name: "Mason B", score: 12 }] });
    expect(rows).toHaveLength(1);
    expect(rows[0].ip_hash).toBe(hashIp("1.2.3.4", "test-salt"));
    expect(rows[0].session).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("updates the same game's entry instead of adding another", async () => {
    const { POST, rows, played } = setup();
    const token = await played();
    await POST(post({ name: "Tester", score: 2, token }));
    const res = await POST(post({ name: "Tester", score: 7, token }));
    expect(await res.json()).toEqual({ entries: [{ name: "Tester", score: 7 }] });
    expect(rows).toHaveLength(1);
    await POST(post({ name: "Tester", score: 3, token: await played() }));
    expect(rows).toHaveLength(2);
  });

  it("ignores a session id in the body: the token decides the row", async () => {
    const { POST, rows, played } = setup();
    await POST(post({ name: "Victim", score: 9, token: await played() }));
    const res = await POST(post({ name: "Thief", score: 10, session: rows[0].session, token: await played() }));
    expect(res.status).toBe(201);
    expect(rows.map((r) => r.name)).toEqual(["Victim", "Thief"]);
  });

  it("rejects a missing token", async () => {
    const { POST, rows } = setup();
    const res = await POST(post({ name: "cheater", score: 5 }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_token" });
    expect(rows).toHaveLength(0);
  });

  it("rejects a forged or tampered token", async () => {
    const { POST, rows, now, advance } = setup();
    const start = now().getTime();
    advance(60);
    const real = await setup().start();
    const forged = [
      issueToken({ session: "0b5e8f3a-6c1d-4f2e-9a7b-3c4d5e6f7a8b", start }, "guessed-salt"),
      `${Buffer.from(JSON.stringify({ s: "x", t: start })).toString("base64url")}.${real.split(".")[1]}`,
      "not-a-token",
      `${real}.extra`,
    ];
    for (const token of forged) {
      const res = await POST(post({ name: "cheater", score: 50, token }));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "bad_token" });
    }
    expect(rows).toHaveLength(0);
  });

  it("rejects an expired token", async () => {
    const { POST, rows, played } = setup();
    const res = await POST(post({ name: "slow", score: 5, token: await played(6 * 60 + 1) }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_token" });
    expect(rows).toHaveLength(0);
  });

  it("rejects a score too high for the time played", async () => {
    const { POST, rows, start, advance } = setup();
    const token = await start();
    advance(0.5);
    const fastest = maxPlausibleScore(30_000);
    expect(fastest).toBe(91);
    const res = await POST(post({ name: "cheater", score: fastest + 1, token }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_score" });
    expect((await POST(post({ name: "quick", score: fastest, token }))).status).toBe(201);
    expect(rows).toHaveLength(1);
  });

  it("rejects a score lower than the one already saved for the game", async () => {
    const { POST, rows, played } = setup();
    const token = await played();
    await POST(post({ name: "Tester", score: 8, token }));
    const res = await POST(post({ name: "Tester", score: 3, token }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_score" });
    expect(rows[0].score).toBe(8);
  });

  it("gives 429 on the sixth post from one IP within 10 minutes", async () => {
    const { POST, rows, played } = setup();
    for (let i = 0; i < 5; i++) {
      expect((await POST(post({ name: "a", score: i + 1, token: await played() }))).status).toBe(201);
    }
    const res = await POST(post({ name: "a", score: 9, token: await played() }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(rows).toHaveLength(5);
    expect((await POST(post({ name: "b", score: 9, token: await played() }, "5.6.7.8"))).status).toBe(201);
  });

  it("allows posts again once the window passes", async () => {
    const { POST, advance, played } = setup();
    for (let i = 0; i < 5; i++) await POST(post({ name: "a", score: 1, token: await played(0) }));
    advance(10.01);
    expect((await POST(post({ name: "a", score: 1, token: await played(0) }))).status).toBe(201);
  });

  it("rejects a huge score with 400 and inserts nothing", async () => {
    const { POST, rows, played } = setup();
    const res = await POST(post({ name: "cheater", score: 10_000_000, token: await played() }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_score" });
    expect(rows).toHaveLength(0);
  });

  it("rejects an offensive name with 400", async () => {
    const { POST, rows, played } = setup();
    const res = await POST(post({ name: "fuck", score: 3, token: await played() }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "offensive_name" });
    expect(rows).toHaveLength(0);
  });

  it("rejects bad JSON and oversized bodies with 400", async () => {
    const { POST, rows } = setup();
    for (const body of ["{nope", { name: "a", score: 1, pad: "x".repeat(5000) }]) {
      const res = await POST(post(body));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "bad_request" });
    }
    expect(rows).toHaveLength(0);
  });

  it("hashes a constant when there is no forwarded IP", async () => {
    const { POST, rows, played } = setup();
    const req = new Request("http://localhost/api/leaderboard", {
      method: "POST",
      body: JSON.stringify({ name: "a", score: 1, token: await played() }),
    });
    expect((await POST(req)).status).toBe(201);
    expect(rows[0].ip_hash).toBe(hashIp("unknown", "test-salt"));
  });
});

describe("GET /api/leaderboard", () => {
  it("returns at most 10 entries, best first, earliest first on ties", async () => {
    const rows: Row[] = Array.from({ length: 14 }, (_, i) => ({
      name: `p${i}`,
      score: (i % 7) + 1,
      ip_hash: "h",
      created_at: i,
    }));
    const { GET } = setup(rows);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const { entries } = await res.json();
    expect(entries).toHaveLength(10);
    expect(entries.map((e: { score: number }) => e.score)).toEqual([7, 7, 6, 6, 5, 5, 4, 4, 3, 3]);
    expect(entries[0]).toEqual({ name: "p6", score: 7 });
  });
});

describe("unavailable", () => {
  it("returns 503 when the store or salt is missing", async () => {
    for (const deps of [{ store: null, salt: "s" }, { store: fakeStore().store, salt: "" }]) {
      const { GET, POST, start } = createLeaderboardHandlers(deps);
      expect((await GET()).status).toBe(503);
      expect((await start()).status).toBe(503);
      const res = await POST(post({ name: "a", score: 1 }));
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "unavailable" });
    }
  });

  it("returns 500 when the store throws", async () => {
    const broken: LeaderboardStore = {
      top: () => Promise.reject(new Error("db down")),
      countSince: () => Promise.reject(new Error("db down")),
      sessionScore: () => Promise.reject(new Error("db down")),
      save: () => Promise.reject(new Error("db down")),
    };
    const { GET, POST } = createLeaderboardHandlers({ store: broken, salt: "s" });
    expect((await GET()).status).toBe(500);
    const token = issueToken({ session: "0b5e8f3a-6c1d-4f2e-9a7b-3c4d5e6f7a8b", start: Date.now() - 60_000 }, "s");
    expect((await POST(post({ name: "a", score: 1, token }))).status).toBe(500);
  });
});

describe("clientIp", () => {
  const ip = (xff: string) => clientIp(new Request("http://x", { headers: { "x-forwarded-for": xff } }));

  it("uses the first forwarded IPv4 as is", () => {
    expect(ip(" 1.2.3.4 , 10.0.0.1")).toBe("1.2.3.4");
    expect(ip("::ffff:1.2.3.4")).toBe("1.2.3.4");
  });

  it("groups IPv6 by its /64 so one visitor can't rotate addresses past the limit", () => {
    expect(ip("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(ip("2001:0db8:0001:0002:ffff:ffff:ffff:ffff")).toBe("2001:db8:1:2::/64");
    expect(ip("2001:db8::5")).toBe("2001:db8:0:0::/64");
  });
});
