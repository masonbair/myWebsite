import { beforeEach, describe, expect, it, vi } from "vitest";

const data: { music: unknown; moving: unknown } = { music: null, moving: null };
vi.mock("@/lib/music-server", () => ({ getMusicPage: async () => data.music }));
vi.mock("@/lib/garmin/server", () => ({ getMoving: async () => data.moving }));

describe("pages with a 'check back later' fallback", () => {
  beforeEach(() => {
    data.music = null;
    data.moving = null;
  });

  it("are kept out of search while their data is missing", async () => {
    for (const page of [await import("@/app/music/page"), await import("@/app/moving/page")]) {
      expect((await page.generateMetadata()).robots).toEqual({ index: false, follow: true });
    }
  });

  it("are indexed once their data loads", async () => {
    data.music = {};
    data.moving = {};
    for (const page of [await import("@/app/music/page"), await import("@/app/moving/page")]) {
      const meta = await page.generateMetadata();
      expect(meta.robots).toBeUndefined();
      expect(meta.alternates?.canonical).toBeDefined();
    }
  });
});
