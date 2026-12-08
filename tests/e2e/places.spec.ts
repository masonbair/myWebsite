import { expect, test } from "@playwright/test";

test.describe("places page", () => {
  test.use({ javaScriptEnabled: false });

  test("answers 'have I been to' without javascript", async ({ page }) => {
    await page.goto("/places");
    await expect(page.getByRole("heading", { level: 1, name: "Places I have been" })).toBeVisible();
    await expect(page.getByRole("list").getByText("Japan", { exact: true })).toBeVisible();

    await page.getByRole("textbox", { name: "A city or country" }).fill("japan");
    await page.getByRole("button", { name: "Ask" }).click();
    await expect(page).toHaveURL(/\/places\?q=japan$/);
    await expect(page.getByRole("status")).toHaveText(/^Yes, I have been to Japan/);

    await page.goto("/places?q=Atlantis");
    await expect(page.getByRole("status")).toHaveText("Not yet. Atlantis is not on my list.");
  });
});

test("country stamp on the board links to the places page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /countries: see the places I have been/ }).click();
  await expect(page).toHaveURL(/\/places$/);
});

test("clicking anywhere on the where-I-am tile opens the places page", async ({ page }) => {
  await page.goto("/");
  // Top-left corner, away from the stamp, where the tile only shows its prompt and text.
  await page.locator("[data-tile-link]").click({ position: { x: 24, y: 24 } });
  await expect(page).toHaveURL(/\/places$/);
});
