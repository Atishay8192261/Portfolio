import { defineConfig, devices } from "@playwright/test";

/** The site as Vercel serves it (`next start`), in Chrome and in Safari's engine. */
export default defineConfig({
  testDir: "test",
  timeout: 45_000,
  fullyParallel: true,
  workers: process.env.CI ? 4 : 2,
  reporter: [["list"], ["json", { outputFile: "out/results.json" }]],
  use: { baseURL: process.env.SITE ?? "http://127.0.0.1:3000" },
  projects: [
    { name: "desktop-chrome", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone-safari", use: { ...devices["iPhone 15"] } },
    { name: "desktop-safari", use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 800 } } },
  ],
});
