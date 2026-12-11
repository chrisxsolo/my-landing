import { expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { fakeSupabase, type FakeOptions } from "./support/fakeSupabase";
import { GET } from "@/app/api/client-sessions/route";
import { POST } from "@/app/api/auth/provision-session/route";
import { sessionForDocument } from "@/lib/portalDocuments/match";

const email = "account@example.invalid";
const account = { id: "owner", email, email_confirmed_at: "2026-01-01" };
let user: typeof account | null;
const row = { id: "session", client_user_id: "other" as string | null, client_email: email,
  session_type: "portrait", session_date: "2027-01-02", gallery_url: "private", internal_notes: "hidden" };
const database = (rows: typeof row[], options?: FakeOptions) => fakeSupabase({ client_sessions: rows, inquiries: [] }, options);
let db: ReturnType<typeof database>;
vi.mock("@/lib/auth/get-user", () => ({ getUserFromRequest: async () => user }));
vi.mock("@/lib/supabaseAdmin", () => ({ createSupabaseAdminClient: () => db.client }));
const request = new NextRequest("https://studio.test/api/client-sessions");
beforeEach(() => { user = account; db = database([{ ...row }]); });

it("does not show another account's session or gallery after a contact email edit", async () => {
  expect(await (await GET(request)).json()).toEqual({ sessions: [] });
});
it("keeps an existing login when the contact email changes without creating a second session", async () => {
  db = database([{ ...row, client_email: "corrected@example.invalid", client_user_id: account.id }]);
  await POST(request);
  expect(db.tables.client_sessions).toHaveLength(1);
  const { sessions } = await (await GET(request)).json();
  expect(sessions[0].id).toBe(row.id);
  expect(JSON.stringify(sessions)).not.toContain("hidden");
});
it("only links unclaimed sessions after email verification", async () => {
  db = database([{ ...row, client_user_id: null }]);
  user = { ...account, email_confirmed_at: "" };
  expect((await POST(request)).status).toBe(401);
  expect(await (await GET(request)).json()).toEqual({ sessions: [] });
  expect(db.tables.client_sessions[0].client_user_id).toBeNull();
  user = account;
  expect((await (await GET(request)).json()).sessions).toHaveLength(1);
  expect(db.tables.client_sessions[0].client_user_id).toBe(account.id);
});
it("cannot overwrite a concurrent account assignment or report it as linked", async () => {
  db = database([{ ...row, client_user_id: null }], { beforeWrite: () => {
    db.tables.client_sessions[0].client_user_id = "winner";
  } });
  expect(await (await POST(request)).json()).toMatchObject({ linked: 0 });
  expect(db.tables.client_sessions[0].client_user_id).toBe("winner");
});
it("does not create sessions when the lookup fails", async () => {
  db = database([], { failRead: { table: "client_sessions", message: "private detail" } });
  const res = await POST(request);
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain("private detail");
  expect(db.tables.client_sessions).toHaveLength(0);
});
it("requires an explicit ID for two identical booking matches", () => {
  const sessions = [row, { ...row, id: "second" }];
  const inquiries = [{ id: 1, session_date: row.session_date, session_type: row.session_type, date_in_mind: null }];
  expect(sessionForDocument(sessions, inquiries, { inquiry_id: 1 })).toBeNull();
  expect(sessionForDocument(sessions, inquiries, { client_session_id: "second" })?.id).toBe("second");
});

it("does not create a third session for a tied admin match", async () => {
  const { ensureAdminPortalSession } = await import("@/lib/adminPortalSessionUpsert");
  db = database([row, { ...row, id: "other" }]);
  await expect(ensureAdminPortalSession(db.client, {
    clientEmail: email, sessionType: row.session_type, sessionDate: row.session_date, currentStatus: "booked",
  })).rejects.toThrow(/multiple/i);
  expect(db.tables.client_sessions).toHaveLength(2);
});
