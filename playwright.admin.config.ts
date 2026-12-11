import { defineConfig } from "@playwright/test";
const remote = process.env.ADMIN_BROWSER_BASE_URL;
export default defineConfig({
  testDir: "./tests/admin-browser",
  use: { baseURL: remote ?? "http://localhost:3100", headless: true },
  workers: 1,
  outputDir: "/tmp/soloxsnaps-admin-contrast-results",
  webServer: remote ? undefined : { command: "npm run dev -- --port 3100", url: "http://localhost:3100", reuseExistingServer: true },
});
