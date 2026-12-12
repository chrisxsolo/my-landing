import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as sync } from "@/app/api/admin/sessions/sync-gmail/route";
import { POST as detect } from "@/app/api/detect-session-date/route";

const state = vi.hoisted(() => ({ answer: {}, calls: 0, row: {} as Record<string, unknown> }));
vi.mock("@/lib/requireAdmin", () => ({ requireAdmin: () => null }));
vi.mock("@/lib/gmailTokens", () => ({ getValidTokens: async () => ({ access_token: "test" }) }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: async () => {
      state.calls++;
      return { content: [{ type: "text", text: JSON.stringify(state.answer) }] };
    } };
  },
}));
vi.mock("@/lib/supabaseAdmin", () => ({ createSupabaseAdminClient: () => db }));
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => db }));

const db = {
  from: () => db, select: () => db, eq: () => db,
  update: (fields: object) => { state.row = { ...state.row, ...fields }; return db; },
  single: async () => ({ data: state.row }),
};
const request = () => new NextRequest("http://localhost/api", {
  method: "POST", body: JSON.stringify({ session_id: "s1", inquiry_id: 1 }),
});
const email = "test@example.test";
const message = {
  internalDate: String(Date.parse("2026-07-02T05:00:00Z")),
  payload: { headers: [{ name: "From", value: email }], mimeType: "text/plain",
    body: { data: Buffer.from("Confirmed for tomorrow from 6-7 pm.").toString("base64url") } },
};

beforeEach(() => {
  state.calls = 0;
  state.row = { email, client_email: email, session_date: null, created_at: "2026-07-02T05:00:00Z" };
  state.answer = { date_text: "tomorrow", date_message: 1, time_text: "6-7 pm", time_message: 1, confidence: "high" };
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("?q=")) return Response.json({ messages: [{ id: "1" }], threads: [{ id: "1" }] });
    return Response.json(url.includes("/threads/") ? { messages: [message] } : message);
  });
});
afterEach(() => vi.unstubAllGlobals());

it("stores a Pacific evening as the correct UTC instant and computes delivery from the local shoot day", async () => {
  const response = await (await sync(request())).json();
  expect(response.session).toMatchObject({ sessionDate: "2026-07-03T01:00:00.000Z", estimatedDeliveryDate: "2026-07-16" });
  expect(state.calls).toBe(1);
});

it("leaves a manually set schedule alone", async () => {
  state.row.session_date = "2026-07-04T23:00:00Z";
  await sync(request());
  expect(state.row.session_date).toBe("2026-07-04T23:00:00Z");
});

it("returns the correctly anchored date for review in the conversation", async () => {
  const response = await (await detect(request())).json();
  expect(response).toMatchObject({ date: "2026-07-02", source: "email", confidence: "high" });
  expect(response.readable).toContain("July 2");
});

it("uses the form submission day without a second model request", async () => {
  state.answer = {};
  state.row.date_in_mind = "tomorrow";
  const response = await (await detect(request())).json();
  expect(response).toMatchObject({ date: "2026-07-02", source: "inquiry" });
  expect(state.calls).toBe(1);
});

it("preserves an open time through storage and displays the agreed day", async () => {
  state.answer = { date_text: "tomorrow", date_message: 1 };
  await sync(request());
  expect(state.row).toMatchObject({ session_day: "2026-07-02", session_date: "2026-07-02" });
});

it("surfaces a different Gmail schedule for owner review", async () => {
  state.row.session_date = "2026-07-04T23:00:00Z";
  const response = await (await sync(request())).json();
  expect(response.message).toMatch(/review.*Jul 2, 2026.*6:00 PM/i);
  expect(state.row.session_date).toBe("2026-07-04T23:00:00Z");
});

it("keeps a managed session in booking approvals without reading mail or calling the model", async () => {
  vi.stubEnv("CRM_ORCHESTRATION_ENABLED","true");
  const lookup = vi.fn().mockResolvedValue({ data:[{id:"approval"}], error:null });
  const spy = vi.spyOn(db,"from").mockReturnValueOnce(db).mockReturnValueOnce({ ...db, select: () => ({
    eq: () => ({ limit:lookup }),
  }) } as unknown as typeof db);
  try {
    expect((await sync(request())).status).toBe(409);
    expect(lookup).toHaveBeenCalledWith(1);
    expect(state.calls).toBe(0);
  } finally { spy.mockRestore(); vi.unstubAllEnvs(); }
});
