// Takes the pictures the page shows, pictures of the page itself, a recording, and its weight.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, devices, webkit } from "@playwright/test";

const SITE = process.env.SITE ?? "http://127.0.0.1:3000";
const out = new URL("../out/", import.meta.url).pathname;
mkdirSync(`${out}img`, { recursive: true });
mkdirSync(`${out}page`, { recursive: true });
const chrome = await chromium.launch();
const only = process.argv[2];

const settle = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => setTimeout(r, 500));
  });

/** Enzo by itself, as the frame shows it. */
async function enzo(name, scene, size, scheme, then) {
  const page = await chrome.newPage({ viewport: size, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: "reduce" });
  await page.goto(`${SITE}/enzo/app/app.html?still&scene=${scene}&theme=${scheme}`);
  await page.locator("html:not(.changing) #root *").first().waitFor();
  await then?.(page);
  await settle(page);
  await page.screenshot({ path: `${out}img/${name}-${scheme}.png` });
  await page.close();
}

async function pictures() {
  const phone = { width: 390, height: 780 };
  const jobs = [];
  for (const scheme of ["light", "dark"]) {
    jobs.push(
      enzo("desk", "ask", { width: 1200, height: 724 }, scheme),
      enzo("home", "home", { width: 1200, height: 750 }, scheme),
      enzo("phone", "ask", { width: 358, height: 680 }, scheme),
      enzo("phone-home", "home", phone, scheme),
      enzo("phone-schedule", "schedule", phone, scheme, (p) =>
        p.getByRole("button", { name: /^Read the release notes/ }).click()),
      enzo("phone-connect", "connect", phone, scheme, async (p) => {
        await p.getByRole("button", { name: "Suggested" }).click();
        await p.getByRole("button", { name: "Connect Notion" }).click();
        await p.getByRole("button", { name: "Add Notion" }).waitFor();
      }),
    );
  }
  jobs.push(enzo("share", "ask", { width: 1200, height: 630 }, "light"));
  await Promise.all(jobs);
}

async function pages() {
  const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
  await Promise.all(
    Object.entries(sizes).flatMap(([size, viewport]) =>
      ["light", "dark"].map(async (scheme) => {
        const page = await chrome.newPage({ viewport, colorScheme: scheme, deviceScaleFactor: size === "phone" ? 2 : 1 });
        await page.goto(`${SITE}/enzo`);
        await page.locator(".stage").scrollIntoViewIfNeeded();
        await page.locator(".stage.live").waitFor();
        await settle(page);
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: `${out}page/${size}-${scheme}-first.png` });
        for (const img of await page.locator("img[loading=lazy]").all()) await img.scrollIntoViewIfNeeded();
        await settle(page);
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: `${out}page/${size}-${scheme}-full.png`, fullPage: true });
        if (scheme === "light") {
          await page.goto(`${SITE}/enzo/privacy`);
          await page.screenshot({ path: `${out}page/${size}-privacy.png` });
        }
        await page.close();
      }),
    ),
  );
}

/** A phone in Safari's engine, tapping through every preview. */
async function recording() {
  const safari = await webkit.launch();
  const phone = devices["iPhone 15"];
  const size = { width: 393, height: 852 };
  const context = await safari.newContext({ ...phone, viewport: size, recordVideo: { dir: `${out}video`, size } });
  const page = await context.newPage();
  await page.goto(`${SITE}/enzo`);
  await page.waitForTimeout(1200);
  await page.locator(".tabs[data-for=preview]").evaluate((el) =>
    scrollTo({ top: el.getBoundingClientRect().top + scrollY - 72, behavior: "smooth" }));
  await page.waitForTimeout(1200);
  await page.locator(".shield").tap();
  await page.locator(".stage.live").waitFor();
  const app = page.frameLocator(".stage iframe");
  await page.waitForTimeout(900);
  await app.getByRole("button", { name: "Send", exact: true }).tap();
  await app.getByText("Sent to Sam.").waitFor();
  await page.waitForTimeout(1500);
  await page.getByRole("tab", { name: "Home" }).tap();
  await page.waitForTimeout(1800);
  await page.getByRole("tab", { name: "Connections" }).tap();
  await page.waitForTimeout(900);
  await app.getByRole("button", { name: "Suggested" }).tap();
  await page.waitForTimeout(700);
  await app.getByRole("button", { name: "Connect Notion" }).tap();
  await app.getByRole("button", { name: "Add Notion" }).waitFor();
  await page.waitForTimeout(1200);
  await page.getByRole("tab", { name: "Scheduled tasks" }).tap();
  await page.waitForTimeout(900);
  await app.getByRole("button", { name: /^Read the release notes/ }).tap();
  await page.waitForTimeout(1500);
  await page.getByRole("tab", { name: "Memories" }).tap();
  await page.waitForTimeout(1800);
  await context.close();
  await safari.close();
}

/** Bytes over the wire: the page before the preview loads, and what the preview adds. */
async function weight() {
  const lines = [];
  for (const [size, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const page = await chrome.newPage({ viewport });
    const seen = [];
    const cdp = await page.context().newCDPSession(page);
    const urls = new Map();
    await cdp.send("Network.enable");
    cdp.on("Network.responseReceived", (e) => urls.set(e.requestId, e.response.url));
    cdp.on("Network.loadingFinished", (e) => seen.push([urls.get(e.requestId) ?? "", e.encodedDataLength]));
    await page.goto(`${SITE}/enzo`);
    await page.locator(".stage").scrollIntoViewIfNeeded();
    await page.locator(".stage.live").waitFor();
    await page.waitForTimeout(500);
    const kb = (all) => Math.round(all.reduce((n, [, b]) => n + b, 0) / 1024);
    const app = seen.filter(([u]) => u.includes("/enzo/app/"));
    lines.push(`${size}: page ${kb(seen.filter((s) => !app.includes(s)))} KB, live preview ${kb(app)} KB`);
    await page.close();
  }
  writeFileSync(`${out}weight.txt`, `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
}

const jobs = { pictures, pages, recording, weight };
for (const [name, job] of Object.entries(jobs)) if (!only || only === name) await job();
await chrome.close();
