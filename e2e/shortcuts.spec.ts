import { expect, test } from "@playwright/test";
import { mapReady, watchErrors } from "./helpers";

test("⌘K finds a location, then F marks it found and the box offers it first", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard shortcuts");
  const errors = watchErrors(page);
  await page.goto("./");
  await mapReady(page);
  const box = page.locator("dialog.palette");

  await page.keyboard.press("ControlOrMeta+k");
  await expect(box).toBeVisible();
  await page.keyboard.type("marquise");
  await page.keyboard.press("Enter");
  await expect(box).toBeHidden();
  const popup = page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content");
  await expect(popup.locator("h3")).toContainText("Marquise Bernard");

  await page.keyboard.press("f");
  await expect(popup.locator(".found-btn")).toHaveAttribute("aria-pressed", "true");

  // With the card open, the box leads with that place.
  await page.keyboard.press("/");
  await expect(box.locator(".palette-place")).toContainText("Marquise Bernard");
  await expect(box.locator("[role=option]").first()).toContainText("Found");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  expect(errors).toEqual([]);
});

test("actions toggle filters, chips narrow the list, and ? lists the keys with an off switch", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "keyboard shortcuts");
  await page.goto("./");
  await mapReady(page);
  const box = page.locator("dialog.palette");

  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("hide found");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/hidefound=1/);
  await expect(box).toBeVisible(); // toggles stay open to show their new state
  await expect(box.locator(".palette-state.on").first()).toBeVisible();

  await page.keyboard.press("Tab"); // All → Locations: no actions there
  await expect(box.locator(".palette-chip[aria-checked=true]")).toHaveText("Locations");
  await expect(box.locator("[role=option]", { hasText: "Hide found" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.keyboard.press("h");
  await expect(page).not.toHaveURL(/hidefound=1/);

  await page.keyboard.press("?");
  const keys = page.locator("dialog.keys");
  await expect(keys).toBeVisible();
  await keys.getByRole("switch").uncheck();
  await page.keyboard.press("Escape");
  await page.keyboard.press("h");
  await expect(page).not.toHaveURL(/hidefound=1/); // letters are off now
});
