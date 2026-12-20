import { expect, test, type Page } from "@playwright/test";
import { mapReady, watchErrors } from "./helpers";

test("loads the map, its tiles and the category list without errors", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("./");
  await page.locator("#map[data-tiles]").waitFor();
  await expect(page.locator("#scroll .kind").first()).toBeAttached();
  expect(await page.locator("#scroll .kind").count()).toBeGreaterThan(30);
  expect(errors).toEqual([]);
});

test("search focuses a location, and marking it found updates the count", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("./");
  await mapReady(page);
  // Phones start with the panel slid off screen (still "visible" to Playwright), so check the class.
  const openPanel = async () => {
    if ((await page.locator("body").getAttribute("class"))?.includes("closed"))
      await page.locator(".ctl-filters").click();
  };
  await openPanel();
  await page.locator("#q").fill("marquise");
  await page.locator("#results [role=option]").first().click();

  const popup = page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content");
  await expect(popup.locator("h3")).toContainText("Marquise Bernard");
  await expect(page).toHaveURL(/view=/);

  const found = popup.locator(".found-btn");
  await expect(found).toHaveText("Mark as found");
  await found.click();
  await expect(found).toHaveText("Found");
  await expect(found).toHaveAttribute("aria-pressed", "true");

  // On phones the panel closes when a result is picked; open it again to read the count.
  if ((await page.locator("body").getAttribute("class"))?.includes("closed"))
    await page.locator(".ctl-filters").click();
  await expect(page.locator(".kind", { hasText: "Collectible cards" }).locator(".count")).toHaveText(/^1 of /);
  // Search results say so too.
  await page.locator("#q").fill("marquise");
  await expect(page.locator("#results [role=option]").first()).toContainText(", found");
  expect(errors).toEqual([]);
});

test("search finds real-world places, districts and categories, and works from the keyboard", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("./");
  await mapReady(page);
  const openPanel = async () => {
    if ((await page.locator("body").getAttribute("class"))?.includes("closed"))
      await page.locator(".ctl-filters").click();
  };
  await openPanel();
  const q = page.locator("#q");

  await q.fill("ritz");
  await expect(page.locator("#results [role=option]", { hasText: "Vice Regal" })).toBeVisible();

  await q.fill("hiden pakages");
  await expect(page.locator(".result-note[role=status]")).toContainText("exactly");
  await expect(page.locator("#results [role=group][aria-label=Categories] [role=option]")).toContainText(
    "Hidden packages",
  );

  await q.fill("xyzzy");
  await expect(page.locator(".result-note[role=status]")).toContainText("No matches");

  // Picking a district shows only the locations inside it, until the chip is cleared.
  await q.fill("key lento");
  await expect(page.locator("#results [role=group][aria-label=Districts] [role=option]")).toContainText("Key Lento");
  await q.press("Enter");
  await expect(page).toHaveURL(/district=Key\+Lento/);
  await openPanel();
  const chip = page.locator(".chip-on", { hasText: "Only Key Lento" });
  await expect(chip).toHaveText(/^Only Key Lento, 0 of [1-9]\d* found/);
  await chip.click();
  await expect(page).not.toHaveURL(/district=/);

  await q.fill("waink scans");
  await page.locator("#results [role=group][aria-label=Categories] [role=option]").first().click();
  await expect(page).toHaveURL(/kinds=[a-z-]+(&|$)/);
  expect(errors).toEqual([]);
});

test("right-clicking the map offers a pre-filled missing-location report", async ({ page, isMobile }) => {
  test.skip(isMobile, "right-click is a desktop gesture; phones use long-press");
  await page.goto("./?view=3/505/480");
  await mapReady(page);
  await page.locator("#map").click({ button: "right", position: { x: 700, y: 400 } });
  const link = page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content a.btn");
  await expect(link).toHaveText("Report a missing location");
  const url = new URL((await link.getAttribute("href"))!);
  expect(url.searchParams.get("template")).toBe("missing-location.yml");
  expect(url.searchParams.get("position")).toMatch(/^x [\d.]+, y [\d.]+$/);
});

test("embed mode starts with the panel closed and links to the full map", async ({ page }) => {
  await page.goto("./?embed=1");
  await expect(page.locator("body")).toHaveClass(/embed/);
  await expect(page.locator("body")).toHaveClass(/closed/);
  await expect(page.getByRole("link", { name: "Open full map" })).toBeVisible();
});

test("publishes the asset index and the wiki export", async ({ request }) => {
  const assets = (await (await request.get("./assets.json")).json()) as { data: Record<string, string> };
  expect(assets.data.locations).toBe("data/locations.json");
  const wiki = (await (await request.get("./wiki/index.json")).json()) as {
    maps: unknown[];
    articles: { path: string }[];
  };
  expect(wiki.maps.length).toBeGreaterThanOrEqual(31);
  expect((await request.get(`./wiki/${wiki.articles[0].path}`)).ok()).toBe(true);
});

test("a location link opens its popup even though it is requested before the map has loaded", async ({ page }) => {
  await page.goto("./?id=hidden-package-001");
  // No mapReady first: the popup waits for the map, which takes longer than 5 s on a slow CI runner.
  await expect(page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content h3")).toContainText(
    "Marquise Bernard",
    { timeout: 15_000 },
  );
});

test("keyboard users can reach on-screen locations through the In view list", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard navigation");
  await page.goto("./?view=4/505/480");
  await mapReady(page);
  const summary = page.locator(".in-view summary");
  await expect(summary).toContainText(/In view \(\d+\)/);
  await summary.focus();
  await page.keyboard.press("Enter");
  const first = page.locator(".in-view li button").first();
  await expect(first).toBeVisible();
  const name = (await first.locator("span").innerText()).split("\n")[0];
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content h3")).toHaveText(name);
  // Focus moved into the popup, onto its first action.
  await expect(page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content .pop-actions :focus")).toHaveCount(
    1,
  );
});

test("each location has a static page for search engines, listed in the sitemap", async ({ page, request }) => {
  // sitemap.xml is an index of one sitemap per language.
  expect(await (await request.get("./sitemap.xml")).text()).toContain("/sitemap-pt-pt.xml</loc>");
  const sitemap = await (await request.get("./sitemap-en.xml")).text();
  expect(sitemap).toContain("/l/hidden-package-001/</loc>");
  expect(await (await request.get("./robots.txt")).text()).toContain("Sitemap: ");

  await page.goto("./l/hidden-package-001/");
  await expect(page).toHaveTitle(/Marquise Bernard, Key Lento/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/l\/hidden-package-001\/$/);
  await page.getByRole("link", { name: "Open on the map" }).click();
  // No mapReady first: the popup waits for the map, which takes longer than 5 s on a slow CI runner.
  await expect(page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content h3")).toContainText(
    "Marquise Bernard",
    { timeout: 15_000 },
  );
});

test("progress moves to another device through a progress link", async ({ browser, isMobile, baseURL }) => {
  test.skip(isMobile, "one device pair is enough");
  const phone = await browser.newContext({ baseURL, permissions: ["clipboard-read", "clipboard-write"] });
  const a = await phone.newPage();
  await a.goto("./?id=hidden-package-001");
  await a.locator(".found-btn").click();
  await expect(a.locator(".found-btn")).toHaveText("Found");
  await a.getByRole("button", { name: "Options" }).click();
  await a.getByRole("button", { name: "Share progress" }).click();
  const link = await a.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\?progress=[a-z0-9]{6}\.[a-z0-9]+\.[A-Za-z0-9_-]+$/);

  const laptop = await browser.newContext({ baseURL });
  const b = await laptop.newPage();
  await b.goto(link);
  const dialog = b.getByRole("dialog", { name: "Load progress from this link?" });
  await expect(dialog).toContainText("The link has 1 found. This device has 0.");
  await dialog.getByRole("button", { name: "Replace mine" }).click();
  await expect(dialog).toBeHidden();
  await expect(b.locator(".kind", { hasText: "Collectible cards" }).locator(".count")).toHaveText(/^1 of /);
  await phone.close();
  await laptop.close();
});

test("a progress link from older map data says so instead of loading", async ({ page }) => {
  await page.goto("./?progress=zzzzzz.AAAA");
  await expect(page.getByRole("dialog")).toContainText("older version of the map data");
});

test("after one visit the map opens with no connection", async ({ page, context }) => {
  await page.goto("./?view=3/505/480");
  await mapReady(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // Reload once while online so the page, its built files and the tiles in view go through the worker.
  await page.reload();
  await mapReady(page);
  await page.locator("#map[data-tiles]").waitFor();

  await context.setOffline(true);
  await page.goto("./?view=3/505/480&district=Hamlet");
  await mapReady(page);
  await page.locator("#map[data-tiles]").waitFor();
  await context.setOffline(false);
});

test("a district link opens on that district, with its found count", async ({ page }) => {
  await page.goto("./?district=Hamlet");
  await mapReady(page);
  await expect(page).toHaveURL(/view=(\d+(\.\d+)?)/);
  const zoom = Number(/view=([\d.]+)/.exec(decodeURIComponent(page.url()))![1]);
  expect(zoom).toBeGreaterThanOrEqual(2); // the whole island fits at about 0.5
  if ((await page.locator("body").getAttribute("class"))?.includes("closed"))
    await page.locator(".ctl-filters").click();
  await expect(page.locator(".chip-on")).toHaveText(/^Only Hamlet, 0 of [1-9]\d* found/);
});

test("a place that is also a synced location shows once, with both sets of details", async ({ page }) => {
  // L1488 (places.json) and clothing-001 (locations.json) are the same shop; the old ?id= still opens it.
  await page.goto("./?id=L1488");
  await mapReady(page);
  const popup = page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content");
  await expect(popup).toContainText("Real life:");
  // The real-world link sits in the card's ⋯ menu, with Copy link and Report a problem.
  await popup.getByRole("button", { name: "More" }).click();
  await expect(page.locator(".pop-menu a", { hasText: "real-world spot" })).toBeVisible();
  await expect(page.locator(".maplibregl-popup:not(.tip)")).toHaveCount(1);
});

test("pressing / opens the search box", async ({ page, isMobile }) => {
  test.skip(isMobile, "a keyboard shortcut");
  await page.goto("./");
  await mapReady(page);
  await page.locator("#map").click({ position: { x: 600, y: 400 } });
  await page.keyboard.press("/");
  const input = page.locator("dialog.palette input");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(""); // the "/" itself is not typed
});

const openPanel = async (page: Page) => {
  if ((await page.locator("body").getAttribute("class"))?.includes("closed"))
    await page.locator(".ctl-filters").click();
};
const shown = (page: Page) => page.locator(".qa-count");

test("category groups are tabs, each with a switch that shows or hides the whole group", async ({ page }) => {
  await page.goto("./");
  await mapReady(page);
  await openPanel(page);
  // A first visit starts on All, every group folded and every category off.
  const all = page.getByRole("tab", { name: "All", exact: true });
  await expect(all).toHaveAttribute("aria-selected", "true");
  await expect(shown(page)).toHaveText(/^0 of /);
  const packages = page.locator(".kind", { hasText: "Hidden packages" });
  await expect(packages).toBeHidden();
  await page.locator("summary", { hasText: "Collectibles" }).click();
  await expect(packages).toBeVisible();
  // The arrow keys move to the next tab and show only its group.
  await all.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /^Activities/ })).toBeFocused();
  await expect(packages).toBeHidden();
  await expect(page.locator(".kind", { hasText: "Races" })).toBeVisible();
  // The switch shows the whole group, then hides it again, without folding it.
  const group = page.getByRole("checkbox", { name: "Show all: Activities" });
  await group.click();
  await expect(group).toBeChecked();
  await expect(page).toHaveURL(/kinds=[a-z]/);
  await group.click();
  await expect(group).not.toBeChecked();
  await expect(page.locator(".kind", { hasText: "Races" })).toBeVisible();
  // Only shows one category.
  await page.locator(".kind", { hasText: "Races" }).hover();
  await page.getByRole("button", { name: "Show only Races" }).click();
  await expect(shown(page)).toHaveText(/^1 of /);
});

test("the map reopens as it was left, and someone's link doesn't change that", async ({ page }) => {
  await page.goto("./");
  await mapReady(page);
  await openPanel(page);
  await page.getByRole("button", { name: "Show all", exact: true }).click();
  await page.getByRole("tab", { name: /^Crime/ }).click();
  await page.getByText("Day", { exact: true }).click();
  await expect(page).toHaveURL(/style=day/);
  await page.reload(); // our own URL: still the same visit
  await mapReady(page);
  await openPanel(page);
  await page.getByRole("tab", { name: /^Activities/ }).click();

  await page.goto("./?kinds=card");
  await mapReady(page);
  await openPanel(page);
  await expect(shown(page)).toHaveText(/^1 of /);
  await page.getByRole("button", { name: "Hide all", exact: true }).click();
  await expect(shown(page)).toHaveText(/^0 of /);

  await page.goto("./");
  await mapReady(page);
  await expect(page).toHaveURL(/style=day/);
  await expect(shown(page)).toHaveText(/^(\d+) of \1$/);
  await expect(page.getByRole("tab", { name: /^Activities/ })).toHaveAttribute("aria-selected", "true");
});

test("links that lean on the default categories still show them", async ({ page }) => {
  const count = async (url: string) => {
    await page.goto(url);
    await mapReady(page);
    return Number.parseInt((await shown(page).textContent())!);
  };
  const defaults = await count("./?view=3/505/480");
  expect(defaults).toBeGreaterThan(10);
  expect(await count("./?kinds=default,hotel")).toBe(defaults + 1);
});

test("Next nearby jumps to the closest unfound location of the same category", async ({ page }) => {
  await page.goto("./?id=meteorite-001");
  await mapReady(page);
  const popup = page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content");
  await expect(popup.locator(".pop-kind")).toContainText(/meteorite/i);
  await expect(page).toHaveURL(/view=/);
  const before = new URL(page.url()).searchParams.get("view");
  await popup.getByRole("button", { name: "Next nearby" }).click();
  await expect(page.locator(".maplibregl-popup:not(.tip)")).toHaveCount(1); // the old one is gone, not just fading
  await expect(popup.locator(".pop-kind")).toContainText(/meteorite/i);
  // Most meteorites share a name, so check the map moved to another one.
  await expect.poll(() => new URL(page.url()).searchParams.get("view")).not.toBe(before);
});

test("an old ?view= link opens centred on the same spot", async ({ page }) => {
  // Map units to game coordinates: gx = x * 32 - 16384, gy = 16384 - y * 32 (README).
  for (const [view, gx, gy] of [
    ["3/505/480", -224, 1024],
    ["5/300/700", -6784, -6016],
  ] as const) {
    await page.goto(`./?view=${view}`);
    await mapReady(page);
    const box = (await page.locator("#map").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const text = (await page.locator(".coords").textContent()) ?? "";
    const [x, y] = [...text.matchAll(/-?[\d,]+/g)].slice(0, 2).map((m) => Number(m[0].replace(/,/g, "")));
    expect(Math.abs(x - gx)).toBeLessThan(40);
    expect(Math.abs(y - gy)).toBeLessThan(40);
  }
});

test("100% checklist shows only the categories that count, with found ones hidden", async ({ page, isMobile }) => {
  test.skip(isMobile, "the panel starts closed on phones");
  await page.goto("./");
  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("checkbox", { name: "100% checklist" }).check();
  await expect(page).toHaveURL(/hidefound=1/);
  await expect(page.locator(".kind", { hasText: "Cocaine flamingos" }).locator("input")).toBeChecked();
  await expect(page.locator(".kind", { hasText: "Hidden packages" }).locator("input")).not.toBeChecked();
});

test("a stunt jump's card shows its challenge as its own row", async ({ page }) => {
  await page.goto("./?id=stunt-jump-004");
  await mapReady(page);
  const popup = page.locator(".maplibregl-popup:not(.tip) .maplibregl-popup-content");
  await expect(popup.locator(".pop-challenge")).toContainText("Challenge");
  await expect(popup.locator(".pop-challenge p")).toHaveText("Land a double backflip.");
  await popup.getByRole("button", { name: "More" }).click();
  await expect(page.locator(".pop-menu .pop-report")).toHaveText("Report a problem");
});
