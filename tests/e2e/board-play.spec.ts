import { expect, test, type Page } from "@playwright/test";
import { boardRowGaps } from "./board-grid";
import { pastPlaces } from "../../content/places";
import { fixtureUrl } from "./fixture-servers";
import full from "./fixtures/full.json";

const ready = (page: Page) => expect(page.locator("html[data-board-motion=ready]")).toHaveCount(1, { timeout: 15_000 });
const stamp = (page: Page) => page.locator("[data-stamp]");

test.describe("terminal tile", () => {
  const input = (page: Page) => page.getByLabel("Type a command");
  const run = async (page: Page, cmd: string) => {
    await input(page).fill(cmd);
    await input(page).press("Enter");
  };

  test("answers whereami from what the board shows", async ({ page }) => {
    await page.goto(fixtureUrl("full"));
    await run(page, "whereami");
    // The fixture's count is a floor under Mason's listed past countries, so a new country never breaks this test.
    const countries = Math.max(full.countriesVisited, new Set(pastPlaces.map((p) => p.country)).size);
    await expect(page.getByRole("log")).toContainText(`Lisbon, Portugal. ${countries} countries so far.`);
  });

  test("the field is 16px on phones so iOS never zooms on focus", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone size only");
    await page.goto(fixtureUrl("full"));
    expect(await input(page).evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
  });

  test("the terminal shows its greeting before the prompt loads", async ({ page }) => {
    await page.goto(fixtureUrl("full"), { waitUntil: "commit" });
    await expect(page.locator('[data-tile="terminal"]')).toContainText("Type help and hit enter.");
  });

  test("clear wipes the screen", async ({ page }) => {
    await page.goto(fixtureUrl("full"));
    await run(page, "help");
    await expect(page.getByRole("log")).toContainText("whereami");
    await run(page, "clear");
    await expect(page.getByRole("log")).toHaveText("");
  });

  test("never says more than the board for a private place", async ({ page, request }) => {
    await page.goto(fixtureUrl("private"));
    await run(page, "whereami");
    await expect(page.getByRole("log")).toContainText("Ohio, United States");
    await expect(page.getByRole("log")).not.toContainText("Testerville");
    const html = await (await request.get(fixtureUrl("private"))).text();
    expect(html).not.toContain("Testerville");
  });

  test("the board stays at 8 tiles or fewer with no holes", async ({ page, isMobile }) => {
    test.skip(isMobile, "row math is for the wide grid");
    await page.goto(fixtureUrl("full"));
    expect(await page.locator("[data-board-grid] > *").count()).toBeLessThanOrEqual(8);
    await expect(page.locator('[data-tile="terminal"]')).toBeVisible();
    expect(await boardRowGaps(page)).toBe(0);
  });
});

test.describe("sticker burst", () => {
  // Stops the navigation after the burst's own (capturing) listener has run, so the stickers can be counted.
  const holdNavigation = (page: Page) =>
    page.evaluate(() => document.addEventListener("click", (e) => (e.target as Element).closest("[data-burst]") && e.preventDefault()));

  test("Book a coffee chat throws stickers", async ({ page }) => {
    await page.goto(fixtureUrl("full"));
    await ready(page);
    await holdNavigation(page);
    await page.locator('[data-tile="hello"] [data-burst]').click();
    expect(await page.locator("[data-burst-sticker]").count()).toBeGreaterThan(5);
    await expect(page.locator("[data-burst-sticker]")).toHaveCount(0, { timeout: 3000 });
  });

  test("the burst never holds up the navigation", async ({ page }) => {
    await page.goto(fixtureUrl("full"));
    await ready(page);
    await page.locator('[data-tile="hello"] [data-burst]').click();
    await expect(page).toHaveURL(/\/coffee$/);
  });

  test("no burst with reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(fixtureUrl("full"));
    await ready(page);
    await holdNavigation(page);
    await page.locator('[data-tile="hello"] [data-burst]').click();
    expect(await page.locator("[data-burst-sticker]").count()).toBe(0);
  });
});

test.describe("passport stamp", () => {
  test("stamp is visible and still before any motion loads", async ({ page }) => {
    // Idle callbacks never fire, so the effects (loaded on idle, 4 s fallback) can't arrive while this checks.
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 0;
    });
    await page.goto(fixtureUrl("full"));
    await expect(stamp(page)).toBeVisible();
    expect(await page.locator("html[data-board-motion]").count()).toBe(0);
    expect(await stamp(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    expect(await stamp(page).evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  });

  test("stamp thumps down once motion loads", async ({ page }) => {
    await page.goto(fixtureUrl("full"));
    await ready(page);
    expect(await stamp(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("stamp-land");
  });

  test("stamp holds still with reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(fixtureUrl("full"));
    await ready(page);
    expect(await stamp(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    await expect(stamp(page)).toBeVisible();
  });
});
