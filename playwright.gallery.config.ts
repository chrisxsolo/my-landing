import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/gallery-browser",
  workers: 1,
  timeout: 60000,
  outputDir: "/tmp/gallery-browser-results",
  use: {
    baseURL: "http://localhost:3100",
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
