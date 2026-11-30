import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { seededOwner, serviceClient, signInAs, supabase } from "./hub-session";

// Runs are never deleted, so each test adds the newest weekly run with a unique title and reads that.
test.describe.configure({ mode: "serial" });

const farDate = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test.describe("nearby page", () => {
  test.skip(!supabase.url, "needs local Supabase running (supabase start)");

  test("signed out, /hub/nearby goes to the login page", async ({ page }) => {
    await page.goto("/hub/nearby");
    await expect(page).toHaveURL(/\/hub\/login/);
  });

  test("the public board lists this week's events under Mason's city, and hides them at a private place", async ({ page }) => {
    const city = `E2Eville ${randomUUID().slice(0, 6)}`;
    const title = `e2e board night ${randomUUID().slice(0, 8)}`;
    const event = { title, topic: "hobbies", date: farDate(1), time: "7:00pm", recurring: null, venue: "Secret Venue 123", url: "https://lu.ma/e2e-board", cost: null, registration: { required: false, deadline: null, note: null } };
    const db = serviceClient();
    expect((await db.from("now_place").insert({ city, region: "Ohio", country: "United States", private: false, time_zone: "America/New_York" })).error).toBeNull();
    expect((await db.from("nearby_runs").insert({ kind: "weekly", local_date: farDate(0), area: city, private: false, picked: [event] })).error).toBeNull();

    await page.goto("/");
    const tile = page.locator('[data-tile="location"]');
    await expect(tile.getByRole("link", { name: `→ ${title}` })).toHaveAttribute("href", "https://lu.ma/e2e-board");
    await expect(tile).not.toContainText("Secret Venue");
    if (process.env.NEARBY_SHOT) await tile.screenshot({ path: `${process.env.NEARBY_SHOT}/nearby-tile.png` });

    expect((await db.from("now_place").insert({ city, region: "Ohio", country: "United States", private: true, time_zone: "America/New_York" })).error).toBeNull();
    await page.reload();
    await expect(page.getByText(title)).toHaveCount(0);
  });

  test.describe("as the owner", () => {
    test.beforeEach(async ({ context }) => {
      await signInAs(context, await seededOwner());
    });

    test("shows the newest weekly list with sign-up deadlines, and saves topics", async ({ page }) => {
      const title = `e2e climb night ${randomUUID().slice(0, 8)}`;
      const event = {
        title,
        topic: "moving",
        date: farDate(2),
        time: "7:00pm",
        recurring: null,
        venue: "Stronghold, Echo Park",
        url: "https://lu.ma/e2e-climb",
        cost: "Free",
        registration: { required: true, deadline: farDate(1), note: "limited to 20" },
      };
      const { error } = await serviceClient()
        .from("nearby_runs")
        .insert({ kind: "weekly", local_date: farDate(0), area: "Los Angeles", private: false, events: [event], picked: [event], pinged: true });
      expect(error).toBeNull();

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/hub/nearby");
      await expect(page.getByRole("heading", { level: 1, name: "Nearby" })).toBeVisible();
      await expect(page.getByRole("heading", { name: /near Los Angeles/ })).toBeVisible();
      const link = page.getByRole("link", { name: title });
      await expect(link).toHaveAttribute("href", "https://lu.ma/e2e-climb");
      await expect(page.getByText(/register by .* \(1d\)/)).toBeVisible();
      await expect(page.getByRole("link", { name: "Nearby", exact: true })).toHaveAttribute("aria-current", "page");
      if (process.env.NEARBY_SHOT) await page.screenshot({ path: `${process.env.NEARBY_SHOT}/nearby-phone.png`, fullPage: true });

      const topics = page.getByLabel("What to look for");
      await topics.fill("climbing: bouldering nights, top rope socials");
      await page.getByRole("button", { name: "Save topics" }).click();
      await expect(page.getByRole("status")).toContainText("Saved");
      await page.reload();
      await expect(page.getByLabel("What to look for")).toHaveValue("climbing: bouldering nights, top rope socials");

      await page.getByLabel("What to look for").fill("no colon here");
      await page.getByRole("button", { name: "Save topics" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "needs a group, a colon" })).toBeVisible();

      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations).toEqual([]);
    });
  });
});
