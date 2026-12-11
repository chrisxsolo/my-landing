import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/gallery-browser",
  projects: [
    { name: "chromium" },
    { name: "webkit", testMatch: "**/gallery.spec.ts", grep: /mobile portrait/, use: { browserName: "webkit", hasTouch: true } },
    { name: "firefox", testMatch: "**/gallery.spec.ts", grep: /mobile portrait/, use: { browserName: "firefox" } },
  ],
  expect: { timeout: 15000 },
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
