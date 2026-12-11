import { defineConfig, devices } from "@playwright/test";
const remote = process.env.ADMIN_BROWSER_BASE_URL;
export default defineConfig({
  testDir: "./tests/admin-browser",
  use: { baseURL: remote ?? "http://localhost:3100", headless: true },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-webkit", testMatch: "**/document-tools.spec.ts", use: { ...devices["iPhone 13"] } },
    { name: "mobile-chromium", testMatch: "**/document-tools.spec.ts", use: { ...devices["Pixel 7"] } },
    { name: "desktop-webkit", testMatch: "**/document-tools.spec.ts", use: { ...devices["Desktop Safari"] } },
    ...(process.env.BRAVE_EXECUTABLE ? [{ name: "brave", testMatch: "**/document-tools.spec.ts",
      use: { ...devices["Desktop Chrome"], launchOptions: { executablePath: process.env.BRAVE_EXECUTABLE } } }] : []),
  ],
  workers: 1,
  outputDir: "/tmp/soloxsnaps-admin-contrast-results",
  webServer: remote ? undefined : { command: "npm run dev -- --port 3100", url: "http://localhost:3100", reuseExistingServer: true },
});
