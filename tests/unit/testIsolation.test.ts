import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

it("refuses a nonlocal API before constructing integration clients", () => {
  const run = spawnSync(process.execPath, ["--import", "tsx", "-e", 'require("./tests/integration/helpers.ts")'], {
    encoding: "utf8", env: { ...process.env, SUPABASE_TEST_URL: "https://example.invalid",
      SUPABASE_TEST_ANON_KEY: "fixture", SUPABASE_TEST_SERVICE_KEY: "fixture" },
  });
  expect(run.status).not.toBe(0);
  expect(run.stderr).toContain("local Supabase");
});

it("does not print credentials when refusing a reset", () => {
  const run = spawnSync("bash", ["scripts/content-engine/reset-test-db.sh"], {
    encoding: "utf8", env: { ...process.env, SUPABASE_TEST_DB_URL: "postgresql://user:fixture-password@example.invalid:5432/postgres" },
  });
  expect(run.status).toBe(1);
  expect(run.stderr).toContain("Refusing");
  expect(run.stderr).not.toContain("fixture-password");
});
