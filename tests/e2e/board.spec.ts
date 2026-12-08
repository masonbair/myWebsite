import { expect, test, type Page } from "@playwright/test";
import { boardRowGaps } from "./board-grid";
import { fixtureUrl } from "./fixture-servers";

test("full board shows location", async ({ page }) => {
  await page.goto(fixtureUrl("full"));
  await expect(page.getByRole("region", { name: "Right now" }).getByText("Lisbon, Portugal")).toBeVisible();
});

test("private place hides city", async ({ page, request }) => {
  await page.goto(fixtureUrl("private"));
  await expect(page.getByRole("region", { name: "Right now" }).getByText("Ohio, United States")).toBeVisible();
  // Raw response, so the RSC payload is checked too.
  const html = await (await request.get(fixtureUrl("private"))).text();
  expect(html).not.toContain("Testerville");
});

test("html never contains lat", async ({ page, request }) => {
  await page.goto(fixtureUrl("coords"));
  await expect(page.getByRole("region", { name: "Right now" }).getByText("Porto, Portugal")).toBeVisible();
  const html = await (await request.get(fixtureUrl("coords"))).text();
  expect(html).not.toContain('"lat"');
  expect(html).not.toContain("lat:");
  expect(html).not.toContain("41.1579");
});

test("board renders when github is null", async ({ page }) => {
  await page.goto(fixtureUrl("full"));
  const link = page.getByRole("link", { name: "See what I am building" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "https://github.com/masonbair");
});

test("no photos leaves out the photo tile, with no old photo standing in and no hole in the grid", async ({ page }) => {
  await page.goto(fixtureUrl("empty"));
  await expect(page.getByRole("heading", { name: "Hey, I am Mason Bair!" })).toBeVisible();
  await expect(page.locator('[data-tile="photo"]')).toHaveCount(0);
  await expect(page.locator('img[src*="/misc/"]')).toHaveCount(0);
  expect(await boardRowGaps(page)).toBe(0);
});

test("no empty grid cells", async ({ page }) => {
  await page.goto(fixtureUrl("empty"));
  const cells = await page.locator("[data-board-grid] > *").evaluateAll((els) =>
    els.map((el) => (el as HTMLElement).innerText.trim().length > 0 || el.querySelector("img") !== null),
  );
  expect(cells.length).toBeGreaterThan(0);
  expect(cells.every(Boolean)).toBe(true);
});

test("mobile has no horizontal scroll", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "phone width only");
  await page.goto(fixtureUrl("full"));
  await expect(page.getByRole("heading", { name: "Hey, I am Mason Bair!" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("hello visible without scroll", async ({ page }) => {
  await page.goto("/");
  const heading = page.getByRole("heading", { name: "Hey, I am Mason Bair!" });
  await expect(heading).toBeVisible();
  const box = await heading.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test.describe("without javascript", () => {
  test.use({ javaScriptEnabled: false });

  test("hello shows without javascript", async ({ page }) => {
    await page.goto("/");
    const heading = page.getByRole("heading", { name: "Hey, I am Mason Bair!" });
    await expect(heading).toBeVisible();
    // toBeVisible ignores opacity, so multiply it up the tree to catch a fade that never finishes.
    await expect
      .poll(() =>
        heading.evaluate((el) => {
          let opacity = 1;
          for (let n: Element | null = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
          return opacity;
        }),
      )
      .toBe(1);
  });
});

test("github tile shows the total and never ships a private repo name", async ({ page, request }) => {
  await page.goto(fixtureUrl("github"));
  await expect(page.getByText("12", { exact: true })).toBeVisible();
  await expect(page.getByText("contributions", { exact: true })).toBeVisible();
  await expect(page.getByText("public commits across")).toBeVisible();
  const html = await (await request.get(fixtureUrl("github"))).text();
  expect(html).not.toContain("secret-client-repo");
});

test("github count never clips", async ({ page }) => {
  await page.goto(fixtureUrl("github"));
  await expect(page.getByText("12", { exact: true })).toBeVisible();
  // A handle, because the locator stops matching once the text is swapped.
  const count = (await page.getByText("12", { exact: true }).elementHandle())!;
  for (const width of [1280, 1024, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [n, label] of [["1,330", "contributions"], ["1", "contribution"]]) {
      const clipped = await count.evaluate(
        (el: HTMLElement, [n, label]) => {
          el.textContent = n;
          el.nextElementSibling!.textContent = label;
          const core = el.closest(".overflow-hidden")!.getBoundingClientRect();
          const pad = parseFloat(getComputedStyle(el.closest(".overflow-hidden")!).paddingRight);
          return [el, el.nextElementSibling!].some((e) => e.getBoundingClientRect().right > core.right - pad + 0.5);
        },
        [n, label],
      );
      expect(clipped, `${n} ${label} at ${width}px`).toBe(false);
    }
  }
});

test.describe("photo slideshow", () => {
  const slideshow = (page: Page) => page.getByRole("group", { name: "Photo slideshow" });
  // A wide photo also gets a blurred backdrop copy with empty alt, which these leave out.
  const photos = (page: Page) => slideshow(page).locator('img:not([alt=""])');
  const visiblePhoto = (page: Page) => slideshow(page).locator('div:not([aria-hidden="true"]) > img:not([alt=""])');

  test("pause button stops rotation, and so does keyboard focus", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    const pause = page.getByRole("button", { name: "Pause photo slideshow" });
    await expect(pause).toBeVisible();
    await expect(pause).toHaveAttribute("aria-pressed", "false");
    const first = await visiblePhoto(page).getAttribute("alt");
    await page.clock.fastForward(6500);
    await expect(visiblePhoto(page)).not.toHaveAttribute("alt", first!);

    await pause.click();
    await page.mouse.move(0, 0);
    await expect(pause).toHaveAttribute("aria-pressed", "true");
    const held = await visiblePhoto(page).getAttribute("alt");
    await page.clock.fastForward(20_000);
    await expect(visiblePhoto(page)).toHaveAttribute("alt", held!);

    // Unpaused but still focused: focus alone keeps it still.
    await pause.click();
    await page.mouse.move(0, 0);
    await expect(pause).toHaveAttribute("aria-pressed", "false");
    await expect(pause).toBeFocused();
    await page.clock.fastForward(20_000);
    await expect(visiblePhoto(page)).toHaveAttribute("alt", held!);

    await pause.blur();
    await page.clock.fastForward(6500);
    await expect(visiblePhoto(page)).not.toHaveAttribute("alt", held!);
  });

  test.describe("without javascript", () => {
    test.use({ javaScriptEnabled: false });

    test("only the first photo is in the server HTML", async ({ page }) => {
      await page.goto("/");
      await expect(photos(page)).toHaveCount(1);
      await expect(photos(page)).toHaveAttribute("loading", "eager");
      const src = await photos(page).getAttribute("src");
      const file = new URL(src!, "http://x").searchParams.get("url") ?? src!;
      // The hello tile is text now, so this photo is often the largest paint and earns its one preload.
      await expect(page.locator(`link[rel="preload"][imagesrcset*="${encodeURIComponent(file)}"]`)).toHaveCount(1);
    });
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("stays on one photo with no control", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "Hey, I am Mason Bair!" })).toBeVisible();
      await page.waitForLoadState("load");
      await page.waitForTimeout(500);
      await expect(page.getByRole("button", { name: "Pause photo slideshow" })).toHaveCount(0);
      await expect(photos(page)).toHaveCount(1);
    });
  });
});

test("reading tile shows three rising topics and links to trends", async ({ page }) => {
  await page.goto(fixtureUrl("full"));
  const tile = page.getByRole("region", { name: "What I am reading about" });
  await expect(tile).toBeVisible();
  await expect(tile.getByRole("listitem")).toHaveCount(3);
  await expect(tile.getByText("AI chips")).toBeVisible();
  await expect(tile.getByRole("link", { name: /See all trends/ })).toHaveAttribute("href", "/trends");
});

test("reading tile is hidden without rising topics", async ({ page }) => {
  await page.goto(fixtureUrl("empty"));
  await expect(page.getByRole("heading", { name: "Hey, I am Mason Bair!" })).toBeVisible();
  await expect(page.getByRole("region", { name: "What I am reading about" })).toHaveCount(0);
});

test("full board rows stay full with the reading tile", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "row math is for the wide grid");
  await page.goto(fixtureUrl("full"));
  await expect(page.getByRole("region", { name: "What I am reading about" })).toBeVisible();
  const gaps = await boardRowGaps(page);
  expect(gaps).toBe(0);
});

test("films tile shows the latest Letterboxd film with its review and links out", async ({ page }) => {
  await page.goto(fixtureUrl("full"));
  const tile = page.locator('[data-tile="films"]');
  await expect(tile.getByText(/^Last watched · /)).toBeVisible();
  const film = tile.getByRole("link", { name: /The Hunger Games: Sunrise on the Reaping/ });
  await expect(film).toHaveAttribute("href", "https://letterboxd.com/masonbair/film/the-hunger-games-sunrise-on-the-reaping/");
  await expect(tile.getByRole("img", { name: "3 out of 5 stars" })).toBeVisible();
  await expect(tile.getByText(/The story and feels of this movie were great!/)).toBeVisible();
  await expect(tile.getByRole("link", { name: "masonbair on Letterboxd" })).toHaveAttribute("href", "https://letterboxd.com/masonbair/");
});

test("films tile is hidden when the feed has no films", async ({ page }) => {
  await page.goto(fixtureUrl("empty"));
  await expect(page.getByRole("heading", { name: "Hey, I am Mason Bair!" })).toBeVisible();
  await expect(page.locator('[data-tile="films"]')).toHaveCount(0);
});
