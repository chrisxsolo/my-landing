// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import AiRulesPanel from "@/app/admin/AiRulesPanel";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it.each([null, { spent: 1.23, held: 2.5, limit: 20 }])("distinguishes site reservations from the email target", async siteBudget => {
  vi.stubGlobal("fetch", vi.fn(async (path: string) => Response.json(path.endsWith("rules") ? null : {
    siteBudget, budget: { percentUsed: 0 }, config: { monthlyBudgetUsd: 5 },
    summary: { estimatedSpendUsd: 0, draftsGenerated: 0, avgInputTokens: 0, avgOutputTokens: 0, avgDurationMs: 0 },
  })));
  render(<AiRulesPanel />);
  const status = await screen.findByRole("status");
  expect(status.textContent).toMatch(/midnight Pacific/i);
  expect(status.textContent).toContain(siteBudget ? "$1.23 estimated · $2.50 on hold · $20 limit" : "Budget unavailable");
  expect(screen.getByText(/of \$5 target/)).toBeTruthy();
});
