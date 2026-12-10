import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/gallery-browsermode", workers: 1, timeout: 180000,
  outputDir: "/tmp/gallery-browsermode-results",
  use: { baseURL: "http://localhost:3100", browserName: "chromium", trace: "retain-on-failure", screenshot: "only-on-failure" },
});
