import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PAGE = "/enzo";

/** Opens the page and waits until Enzo has drawn in the frame. Fails on any page error. */
async function open(page, { path = PAGE } = {}) {
  const wrong = [];
  const asked = [];
  page.on("console", (m) => m.type() === "error" && wrong.push(m.text()));
  page.on("pageerror", (e) => wrong.push(String(e)));
  page.on("requestfailed", (r) => wrong.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => r.status() >= 400 && wrong.push(`${r.status()} ${r.url()}`));
  page.on("request", (r) => asked.push(r.url()));
  await page.goto(path);
  await page.locator(".stage").scrollIntoViewIfNeeded();
  const shield = page.locator(".shield");
  if (await shield.isVisible()) await shield.click();
  await expect(page.locator(".stage.live")).toBeVisible({ timeout: 20_000 });
  const enzo = page.frameLocator(".stage iframe");
  return { enzo, wrong, asked };
}
const scene = async (page, name) => {
  await page.getByRole("tab", { name }).click();
};

test.describe("each preview, clicked through", () => {
  test("approve an email: Send", async ({ page }) => {
    const { enzo, wrong } = await open(page);
    await expect(enzo.getByRole("heading", { name: "Send this email?" })).toBeVisible();
    await expect(enzo.getByRole("article", { name: "The email" })).toContainText("sam@example.com");
    await enzo.getByRole("button", { name: "Send", exact: true }).click();
    const sent = enzo.getByText("Sent to Sam.");
    await expect(sent).toBeVisible();
    // The app follows its answer: it ends above the message box, not under it.
    await expect
      .poll(async () => {
        const [words, dock] = [await sent.boundingBox(), await enzo.locator('textarea[aria-label="Message"]').boundingBox()];
        // No box for a moment: the reply being typed makes way for the finished one.
        return words && dock ? dock.y - (words.y + words.height) : -1;
      })
      .toBeGreaterThan(0);
    await expect(enzo.getByRole("heading", { name: "Send this email?" })).toHaveCount(0);
    expect(wrong).toEqual([]);
  });

  for (const size of [null, { width: 320, height: 700 }, { width: 390, height: 664 }, { width: 1280, height: 720 }])
  test(`approve an email opens clean${size ? ` at ${size.width}x${size.height}` : ""}: nothing behind the top bar, nothing on the card`, async ({ page }) => {
    if (size) await page.setViewportSize(size);
    const { enzo } = await open(page);
    const at = (l) => l.boundingBox();
    const card = await at(enzo.locator(".approval"));
    const send = await at(enzo.getByRole("button", { name: "Send", exact: true }));
    const dock = await at(enzo.locator(".composer"));
    const more = await at(enzo.getByRole("button", { name: "More", exact: true }));
    const search = await at(enzo.getByRole("button", { name: /^Search/ }).first());
    // The card is whole: below the top bar, and its buttons clear of the message box.
    expect(card.y).toBeGreaterThan(search.y + search.height);
    expect(send.y + send.height).toBeLessThan(dock.y);
    // Everything before it is above the frame, not half behind the bar.
    const before = await enzo
      .locator(".items > li, .needs-row > *")
      .evaluateAll((all) => all.map((e) => e.getBoundingClientRect().bottom));
    expect(before.length).toBeGreaterThan(3);
    expect(Math.max(...before)).toBeLessThanOrEqual(1);
    // The menu button doesn't sit on the card.
    const apart = more.y + more.height <= card.y || more.x >= card.x + card.width;
    expect(apart, `menu button to ${more.y + more.height}, card from ${card.y}`).toBe(true);
  });

  test("approve an email: Don't send, then ask for a reminder and find it in Settings", async ({ page }) => {
    const { enzo, wrong } = await open(page);
    await enzo.getByRole("button", { name: "Don't send" }).click();
    await expect(enzo.getByText("Okay, I didn't send it.")).toBeVisible();
    const box = enzo.locator('textarea[aria-label="Message"]');
    await box.fill("Remind me to water the plants on Sunday");
    await box.press("Enter");
    await expect(enzo.getByText("Setting a reminder: Water the plants")).toBeVisible();
    await expect(enzo.getByText(/First one:/)).toBeVisible();
    await enzo.getByRole("button", { name: /^Settings/ }).click();
    await enzo.getByRole("button", { name: "Scheduled tasks" }).click();
    await expect(enzo.getByText("Water the plants", { exact: true })).toBeVisible();
    expect(wrong).toEqual([]);
  });

  test("approve an email: Edit shows a new card with the change", async ({ page }) => {
    const { enzo, wrong } = await open(page);
    await enzo.getByRole("button", { name: "Edit", exact: true }).click();
    await enzo.getByRole("form", { name: "Edit the email" }).getByLabel("Message").fill("Hi Sam,\n\nMake it 8.\n\nAlex");
    await enzo.getByRole("button", { name: "Ask Enzo to change it" }).click();
    await expect(enzo.getByRole("article", { name: "The email" })).toContainText("Make it 8.");
    await expect(enzo.getByRole("button", { name: "Send", exact: true })).toBeVisible();
    expect(wrong).toEqual([]);
  });

  test("an ask it can't answer says so plainly", async ({ page }) => {
    const { enzo, wrong } = await open(page);
    await enzo.getByRole("button", { name: "Don't send" }).click();
    await expect(enzo.getByText("Okay, I didn't send it.")).toBeVisible();
    const box = enzo.locator('textarea[aria-label="Message"]');
    await box.fill("What is the capital of France?");
    await box.press("Enter");
    await expect(enzo.getByText(/No AI model runs on this page/)).toBeVisible();
    expect(wrong).toEqual([]);
  });

  test("home: arrange, hide, keep an idea, make it weekly, review", async ({ page }) => {
    const { enzo, wrong } = await open(page);
    await scene(page, "Home");
    await expect(enzo.getByRole("region", { name: "Your brief" })).toBeVisible();
    await enzo.getByRole("button", { name: "Arrange" }).click();
    // Widgets sway while they can be moved, so "wait until it is still" never ends.
    await enzo.getByRole("button", { name: "Hide Weather" }).click({ force: true });
    await enzo.getByRole("button", { name: "Done", exact: true }).click();
    await expect(enzo.getByRole("button", { name: "Show Weather" })).toBeVisible();
    await enzo.getByRole("button", { name: /^Dismiss: .*update PostgreSQL/ }).click();
    await expect(enzo.getByText(/One thing to do: update PostgreSQL/)).toHaveCount(0);
    await enzo.getByRole("button", { name: /^Review/ }).click();
    await expect(enzo.getByRole("heading", { name: "Send this email?" })).toBeVisible();
    // It lands on the card, with nothing half behind the top bar.
    await expect
      .poll(() => enzo.locator(".needs-row > *").evaluate((e) => e.getBoundingClientRect().bottom))
      .toBeLessThanOrEqual(1);
    expect(wrong).toEqual([]);
  });

  test("connections: connect a service, see its tools, add it, remove it", async ({ page }) => {
    const { enzo, wrong } = await open(page);
    await scene(page, "Connections");
    await expect(enzo.getByText("Linear", { exact: true })).toBeVisible();
    await enzo.getByRole("button", { name: "Suggested" }).click();
    await enzo.getByRole("button", { name: "Connect Notion" }).click();
    await expect(enzo.getByText("Create a page")).toBeVisible();
    await enzo.getByRole("button", { name: "Add Notion" }).click();
    await expect(enzo.getByText(/Added Notion/)).toBeVisible();
    await enzo.getByRole("button", { name: "Remove Notion" }).click();
    await enzo.getByRole("group", { name: "Remove Notion?" }).getByRole("button", { name: "Remove" }).click();
    await expect(enzo.getByText(/Removed Notion/)).toBeVisible();
    expect(wrong).toEqual([]);
  });

  test("scheduled tasks: past runs, pause, resume, cancel", async ({ page }) => {
    const { enzo, wrong } = await open(page);
    await scene(page, "Scheduled tasks");
    await enzo.getByRole("button", { name: /^Read the release notes/ }).click();
    await expect(enzo.getByRole("list", { name: "Previous runs" }).getByRole("listitem")).toHaveCount(3);
    await enzo.getByRole("button", { name: "Pause" }).click();
    await expect(enzo.getByText(/Paused: it runs nothing/)).toBeVisible();
    await enzo.getByRole("button", { name: "Resume" }).click();
    await expect(enzo.getByText(/Paused: it runs nothing/)).toHaveCount(0);
    await enzo.getByRole("button", { name: "Cancel it" }).click();
    await enzo.getByRole("button", { name: /^Yes, cancel/ }).click();
    await expect(enzo.getByText("2 scheduled")).toBeVisible();
    expect(wrong).toEqual([]);
  });

  test("memories: don't bring up, sensitive topics", async ({ page }) => {
    const { enzo, wrong } = await open(page);
    await scene(page, "Memories");
    const seat = enzo.getByRole("listitem").filter({ hasText: "Prefers aisle seats" });
    await seat.getByRole("button", { name: "Don't bring up" }).click();
    await expect(seat.getByText("quiet")).toBeVisible();
    const topics = enzo.getByRole("checkbox", { name: "Keep sensitive topics out of memory" });
    await topics.click();
    await expect(topics).toBeChecked();
    expect(wrong).toEqual([]);
  });
});

test("the page talks about the product, not how it was made", async ({ page }) => {
  await page.goto("/enzo");
  const words = await page.evaluate(() => {
    const meta = [...document.querySelectorAll("meta[content]")].map((m) => m.content);
    return [document.title, ...meta, document.body.textContent].join(" ");
  });
  expect(words).not.toMatch(/\btests? pass|server tests|decision record|pull request|\bPRs?\b|\bCI\b|coding agents|0\.4\.1/);
  await page.locator(".top nav a", { hasText: "What it does" }).evaluate((a) => a.click());
  await expect(page.getByRole("heading", { name: "Things you can hand it" })).toBeInViewport();
});

test("the preview reaches nothing but its own files, and stores nothing", async ({ page, baseURL }) => {
  const { enzo, asked } = await open(page);
  await enzo.getByRole("button", { name: "Send", exact: true }).click();
  await expect(enzo.getByText("Sent to Sam.")).toBeVisible();
  for (const name of ["Home", "Connections", "Scheduled tasks", "Memories"]) await scene(page, name);
  await page.waitForTimeout(400);
  expect([...new Set(asked.map((u) => new URL(u).origin))]).toEqual([new URL(baseURL).origin]);
  expect(await page.evaluate(() => [localStorage.length, document.cookie])).toEqual([0, ""]);
});

test("no working field takes a key or a password", async ({ page }) => {
  const { enzo } = await open(page);
  await scene(page, "Connections");
  await enzo.getByRole("button", { name: "Manage Google in Accounts" }).click();
  await expect(enzo.getByText(/Keys stay in your computer's vault/)).toBeVisible();
  await page.waitForTimeout(200);
  await expect(enzo.locator('input[type="password"]:not([disabled])')).toHaveCount(0);
});

test("the page keeps its own scroll, focus and Back while previews change", async ({ page }) => {
  await open(page);
  // The tabs clear of the header, so pressing one needs no scroll.
  await page.evaluate(() => {
    const tabs = document.querySelector(".tabs[data-for=preview]");
    scrollTo(0, tabs.getBoundingClientRect().top + scrollY - 80);
  });
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => [scrollY, history.length]);
  for (const name of ["Home", "Connections", "Scheduled tasks", "Memories", "Approve an email"]) {
    await scene(page, name);
    await page.waitForTimeout(700);
    await expect(page.getByRole("tab", { name })).toBeFocused();
  }
  const after = await page.evaluate(() => [scrollY, history.length]);
  expect(after[1]).toBe(before[1]);
  expect(Math.abs(after[0] - before[0])).toBeLessThan(2);
});

test("a link to one preview opens it", async ({ page }) => {
  const { enzo } = await open(page, { path: `${PAGE}?preview=schedule` });
  await expect(page.getByRole("tab", { name: "Scheduled tasks" })).toHaveAttribute("aria-selected", "true");
  await expect(enzo.getByText("3 scheduled")).toBeVisible();
});

test("keyboard: skip link, tabs by arrows, into Enzo, Send", async ({ page, browserName, isMobile }) => {
  test.skip(isMobile, "no keyboard on a phone");
  const { enzo } = await open(page);
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator(".skip").focus();
  await expect(page.locator(".skip")).toBeInViewport();
  await page.getByRole("tab", { name: "Approve an email" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Home", exact: true })).toBeFocused();
  await expect(enzo.getByRole("region", { name: "Your brief" })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(enzo.getByRole("heading", { name: "Send this email?" })).toBeVisible();
  await page.waitForTimeout(400);
  // Safari's Tab skips buttons unless the user turned that on: Chrome walks it.
  test.skip(browserName === "webkit", "Tab reaches buttons in Safari only with its own setting");
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const el = document.activeElement;
      return el?.tagName === "IFRAME" ? el.contentDocument.activeElement?.textContent : null;
    });
    if (at === "Send") break;
  }
  await page.keyboard.press("Enter");
  await expect(enzo.getByText("Sent to Sam.")).toBeVisible();
});

test("less motion: nothing moves, everything still works", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { enzo } = await open(page);
  await enzo.getByRole("button", { name: "Send", exact: true }).click();
  await expect(enzo.getByText("Sent to Sam.")).toBeVisible();
  const moving = await page.evaluate(() => {
    const inner = document.querySelector(".stage iframe").contentDocument;
    return [...document.getAnimations(), ...inner.getAnimations()].filter((a) => a.playState === "running").length;
  });
  expect(moving).toBe(0);
});

test("a finger scrolls past the preview until it is tapped", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones only");
  await page.goto(PAGE);
  await page.locator(".stage").scrollIntoViewIfNeeded();
  await expect(page.locator(".shield")).toBeVisible();
  await expect(page.locator(".stage iframe")).toHaveJSProperty("inert", true);
  await page.locator(".shield").tap();
  await expect(page.locator(".shield")).toBeHidden();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".shield")).toHaveJSProperty("hidden", false);
});

for (const width of [320, 375, 390, 768, 1024, 1440, 1920])
  test(`nothing is wider than a ${width}px window`, async ({ page, isMobile }) => {
    test.skip(isMobile, "sizes are set here");
    await page.setViewportSize({ width, height: 800 });
    for (const path of [PAGE, "/enzo/privacy", "/enzo/terms"]) {
      await page.goto(path);
      const [doc, win] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      expect(doc, path).toBeLessThanOrEqual(win);
    }
  });

for (const scheme of ["light", "dark"])
  test(`accessibility rules hold in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    for (const path of [PAGE, "/enzo/privacy", "/enzo/terms"]) {
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page }).exclude("iframe").analyze();
      expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
    }
  });

test("Copy copies the install command", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "only Chrome lets a test read the clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(PAGE);
  await page.getByRole("button", { name: "Copy" }).first().click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "curl -fsSL https://github.com/Atishay8192261/Enzo/releases/latest/download/install.sh | sh",
  );
});

test("without JavaScript the page still reads whole", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto(PAGE);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("img", { name: /Enzo in the browser/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "privacy policy" })).toBeVisible();
  await context.close();
});

test("every link on the pages answers", async ({ page, request, browserName, isMobile }) => {
  test.skip(browserName !== "chromium" || isMobile, "once is enough");
  test.setTimeout(120_000);
  const links = new Set();
  for (const path of [PAGE, "/enzo/privacy", "/enzo/terms"]) {
    await page.goto(path);
    for (const l of await page.locator("a[href]").evaluateAll((all) => all.map((a) => a.href))) links.add(l);
  }
  const bad = [];
  const unsure = [];
  for (const link of links) {
    const [url, hash] = link.split("#");
    if (hash && url.startsWith(new URL(page.url()).origin)) {
      await page.goto(url);
      if ((await page.locator(`[id="${hash}"]`).count()) === 0) bad.push(`${link}: no such place`);
      continue;
    }
    // GitHub slows down a machine that asks fast: wait and ask again before calling a link dead.
    let status = 0;
    for (let go = 0; go < 4 && (status === 0 || status === 429); go++) {
      if (go) await new Promise((r) => setTimeout(r, 4000 * go));
      status = await request.get(url).then((r) => r.status(), String);
    }
    // atie.dev answers robots with 403 and GitHub may keep saying 429: reported, not hidden.
    if (status === 429 || (status === 403 && new URL(url).hostname === "www.atie.dev")) unsure.push(`${status} ${link}`);
    else if (status !== 200) bad.push(`${status} ${link}`);
  }
  console.log(`checked ${links.size} links; no clear answer for: ${unsure.join(", ") || "none"}`);
  expect(bad).toEqual([]);
});
