import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/session-reminders/route";
const mocks = vi.hoisted(() => ({ generate: vi.fn(), from: vi.fn(), tokens: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create: mocks.generate }; } }));
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => ({ from: mocks.from }) }));
vi.mock("@/lib/gmailTokens", () => ({ getValidTokens: mocks.tokens }));
const request = (body: unknown, authenticated = true) => new NextRequest("https://example.com/api/session-reminders", { method: "POST", headers: { "Content-Type": "application/json", ...(authenticated ? { Cookie: "admin_session=test-secret" } : {}) }, body: JSON.stringify(body) });
beforeEach(() => {
  vi.resetAllMocks(); process.env.ADMIN_SESSION_SECRET = "test-secret";
  mocks.tokens.mockResolvedValue(null);
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: { id: 12, name: "Sabrina Test", email: "test@example.com", session_date: "2026-12-12", message: "Graduation", preferred_time: "3:30 pm", location: "Gleeson Library" } }), in: vi.fn().mockResolvedValue({ data: [{ key: "reminder_instructions_day-before", value: "Write a night-before check-in." }] }) };
  mocks.from.mockReturnValue(query);
  mocks.generate.mockResolvedValue({ content: [{ type: "text", text: "Hey Sabrina, just wanted to reach out the night before your session tomorrow." }] });
});
it("requires admin auth and rejects bad input before reading records", async () => {
  expect((await POST(request({ inquiry_id: 12 }, false))).status).toBe(401);
  for (const body of [null, { inquiry_id: {} }, { inquiry_id: 12, reminder_id: "unknown" }]) expect((await POST(request(body))).status).toBe(400);
  expect(mocks.from).not.toHaveBeenCalled();
});
it("generates only the requested reminder, overrides evening style notes, and repairs the opening", async () => {
  const result = await POST(request({ inquiry_id: 12, reminder_id: "day-before" }));
  expect(result.status).toBe(200);
  expect(mocks.generate).toHaveBeenCalledTimes(1);
  expect(mocks.generate.mock.calls[0][0].system).toContain("Never describe this check-in as happening at night");
  expect(mocks.generate.mock.calls[0][0].messages[0].content).toContain("Gleeson Library");
  const data = await result.json();
  expect(data.reminders).toHaveLength(1);
  expect(data.reminders[0].body).toContain("reach out ahead of your session");
  expect(data.reminders[0].html).not.toContain("the night before");
});
it("preserves the existing all-five response when no reminder is selected", async () => {
  const result = await POST(request({ inquiry_id: "12" }));
  expect((await result.json()).reminders).toHaveLength(5);
  expect(mocks.generate).toHaveBeenCalledTimes(5);
});
it("prepares an external-invoice payment check-in without inventing an amount or calling AI", async () => {
  const result = await POST(request({ inquiry_id: 12, reminder_id: "payment" }));
  const data = await result.json();
  expect(data.reminders[0].body).toContain("If you've already sent it");
  expect(data.reminders[0].body).not.toContain("$");
  expect(mocks.generate).not.toHaveBeenCalled();
});
it("returns a useful error when generation fails", async () => {
  mocks.generate.mockRejectedValue(new Error("AI unavailable"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const result = await POST(request({ inquiry_id: 12, reminder_id: "day-before" }));
  expect(result.status).toBe(502);
  expect((await result.json()).error).toContain("Could not prepare");
  log.mockRestore();
});
