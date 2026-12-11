import { expect, it, vi } from "vitest";
import { callCrm } from "../../../scripts/dot-crm/client";

it("reports a malformed successful HTTP response as an MCP error", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(new Response("<html>Temporary outage</html>", { status: 200 }));
  const result = await callCrm("a".repeat(64), { action: "status" }, request);
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({ error: expect.stringContaining("unreadable") });
});

it.each([null, [], "success"].map((value) => [value]))("rejects non-object JSON responses: %j", async (value) => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(value));
  const result = await callCrm("a".repeat(64), { action: "status" }, request);
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({ error: expect.any(String) });
});

it.each([[200, { connected: true }, false], [409, { error: "Existing drafts" }, true]] as const)("preserves valid JSON at HTTP %i", async (status, data, isError) => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(data, { status }));
  const result = await callCrm("a".repeat(64), { action: "status" }, request);
  expect(result.isError).toBe(isError);
  expect(result.structuredContent).toEqual(data);
});
