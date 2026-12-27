import { defineConfig, devices } from "@playwright/test";

const port = process.env.PLAYWRIGHT_PORT ?? "4669";
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e/workspace",
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL,
    launchOptions: process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npm run dev -- --mode test --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "tablet-landscape", use: { ...devices["Desktop Chrome"], viewport: { width: 1024, height: 768 } } },
    { name: "tablet-portrait", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } } },
    {
      name: "mobile",
      // WebKit on shared Linux runners can take over 30s for a full restore or multi-page settlement.
      // Keep the individual assertion deadlines unchanged.
      timeout: process.env.CI ? 60_000 : 30_000,
      use: {
        ...devices["iPhone 16 Pro Max"],
        browserName: process.env.PLAYWRIGHT_CHANNEL ? "chromium" : "webkit",
        // Primary full-screen/PWA canvas. Individual pressure tests also cover
        // the shorter Safari visual viewport produced by browser chrome.
        viewport: { width: 440, height: 956 },
      },
    },
  ],
});
