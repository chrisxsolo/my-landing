import { defineConfig, devices } from "@playwright/test";
const remote = process.env.ADMIN_BROWSER_BASE_URL;
const interactionSpecs = ["**/booking-approvals.spec.ts", "**/document-tools.spec.ts", "**/interactions.spec.ts"];
export default defineConfig({
  timeout: 60000,
  testDir: "./tests/admin-browser",
  use: { baseURL: remote ?? "http://localhost:3100", headless: true, screenshot: "only-on-failure", reducedMotion: "reduce" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testMatch: interactionSpecs, use: { ...devices["Desktop Firefox"] } },
    { name: "mobile-webkit", testMatch: interactionSpecs, use: { ...devices["iPhone 13"] } },
    { name: "mobile-chromium", testMatch: interactionSpecs, use: { ...devices["Pixel 7"] } },
    { name: "desktop-webkit", testMatch: interactionSpecs, use: { ...devices["Desktop Safari"] } },
    ...(process.env.BRAVE_EXECUTABLE ? [{ name: "brave", testMatch: interactionSpecs,
      use: { ...devices["Desktop Chrome"], launchOptions: { executablePath: process.env.BRAVE_EXECUTABLE } } }] : []),
  ],
  workers: 1,
  outputDir: "/tmp/soloxsnaps-admin-contrast-results",
  webServer: remote ? undefined : { command: "npm run dev -- --port 3100", url: "http://localhost:3100", reuseExistingServer: !process.env.CI },
});
