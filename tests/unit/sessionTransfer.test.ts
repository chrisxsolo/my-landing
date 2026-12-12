import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/admin/sessions/route";
import { fakeSupabase } from "./support/fakeSupabase";

const session = { id: "session", client_user_id: "owner", client_email: "owner@example.invalid",
  google_linked_at: "2026-12-01", current_status: "booked" };
let db = fakeSupabase({});
vi.mock("@/lib/supabaseAdmin", () => ({ createSupabaseAdminClient: () => db.client }));
beforeEach(() => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "synthetic");
  db = fakeSupabase({ client_sessions: [{ ...session }] });
});
afterEach(() => vi.unstubAllEnvs());
const edit = (changes: Record<string, unknown>) => PATCH(new NextRequest("https://studio.test/api/admin/sessions", {
  method: "PATCH", headers: { cookie: "admin_session=synthetic" },
  body: JSON.stringify({ id: session.id, ...changes }),
}));

it("requires confirmation of the previous address before granting a different account access", async () => {
  const change = { clientEmail: "new@example.invalid" };
  expect((await edit(change)).status).toBe(409);
  expect((await edit({ ...change, previousClientEmail: "stale@example.invalid" })).status).toBe(409);
  expect(db.tables.client_sessions[0]).toEqual(session);
  expect((await edit({ ...change, previousClientEmail: session.client_email })).status).toBe(200);
  expect(db.tables.client_sessions[0]).toMatchObject({
    client_user_id: null, google_linked_at: null, client_email: change.clientEmail,
  });
});
it("keeps the login during a normal edit and rejects a stale save", async () => {
  expect((await edit({ clientEmail: session.client_email.toUpperCase(), location: "Studio" })).status).toBe(200);
  expect(db.tables.client_sessions[0].client_user_id).toBe("owner");
  db = fakeSupabase({ client_sessions: [{ ...session }] }, { beforeWrite() {
    db.tables.client_sessions[0].client_email = "changed@example.invalid";
  } });
  expect((await edit({ clientEmail: session.client_email })).status).toBe(409);
  expect(db.tables.client_sessions[0].client_email).toBe("changed@example.invalid");
});

it("saves Pacific evenings and date-only edits without moving the calendar or the delivery day", async () => {
  expect((await edit({ sessionDate: "2027-02-13T16:00" })).status).toBe(200);
  expect(db.tables.client_sessions[0]).toMatchObject({
    session_date: "2027-02-14T00:00:00.000Z", session_day: "2027-02-13", estimated_delivery_date: "2027-02-27",
  });
  expect((await edit({ sessionDate: "2027-02-14" })).status).toBe(200);
  expect(db.tables.client_sessions[0]).toMatchObject({ session_date: "2027-02-14", session_day: "2027-02-14" });
  expect((await edit({ sessionDate: "2027-02-31" })).status).toBe(400);
});
