import { STARTER_TEMPLATE_BODY } from "@/lib/contracts/starterTemplate";
import { beforeAll, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { anon, resetDb, service as db } from "./helpers";
import { STUDIO, TODAY } from "./contractFixtures";
import { factsSchema, TABLE } from "@/lib/bookingApprovals/model";
import { addCalendarDays } from "@/lib/invoices/deadlinePresets";

async function reviewed(row: import("@/lib/bookingApprovals/model").Approval) {
  const { previews, reviewHash } = await import("@/lib/bookingApprovals/delivery");
  return reviewHash(row, await previews({ db, today: TODAY }, row));
}
beforeAll(async () => {
  resetDb();
  await db
    .from("contract_templates")
    .insert({ name: "Rehearsal", body: STARTER_TEMPLATE_BODY, service_keys: [], countersign_required: true })
    .throwOnError();
  await db.from("contract_settings").update(STUDIO).eq("id", 1).throwOnError();
  await db
    .from("invoice_settings")
    .update({ zelle_recipient: "studio@example.org", accepted_methods: ["zelle"] })
    .eq("id", 1)
    .throwOnError();

  vi.stubEnv("CLIENT_LINK_SECRET", randomUUID());
  vi.stubEnv("BOOKING_SEND", "false");
  vi.stubEnv("BOOKING_SHADOW", "false");
  vi.stubEnv("BOOKING_APPROVALS", "true");
  vi.stubEnv("BOOKING_GALLERIES", "true");
});
it("denies anonymous reads and exposes an empty service-only queue", async () => {
  expect((await db.from(TABLE).select("id")).error).toBeNull();
  expect((await anon.from(TABLE).select("id")).error).toBeTruthy();
  expect((await anon.from("booking_approval_queue").select("*")).error).toBeTruthy();
  expect((await anon.from("booking_approval_events").select("*")).error).toBeTruthy();
});
it("saves together, locks linked editors, rejects stale approvals and claims one Gmail dispatch", async () => {
  const { save, lookup } = await import("@/lib/bookingApprovals/store");
  const { deliver } = await import("@/lib/bookingApprovals/delivery");
  const { data: person } = await db
    .from("inquiries")
    .insert({ name: "Taylor", email: "taylor@example.org", message: "Synthetic" })
    .select()
    .single()
    .throwOnError();
  const f = factsSchema.parse({
    name: "Taylor",
    date: addCalendarDays(TODAY, 100),
    time: "15:30",
    location: "SJSU",
    packageKey: "graduation:standard",
    extras: { extraOutfit: 1 },
  });
  const ctx = { db, today: TODAY };
  const results = await Promise.allSettled([save(ctx, person, null, f), save(ctx, person, null, f)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const first = (await lookup(db, person.id))!;
  expect(first).toMatchObject({ issue_date: TODAY, state: "ready", total: 57500, deposit: 28750 });
  expect((await db.rpc("issue_invoice", { p_id: first.invoice_id })).error).toBeTruthy();
  const second = await save(ctx, person, first, { ...f, base: 32500, reason: "Negotiated price", time: "16:00" });
  expect(second).toMatchObject({
    invoice_id: first.invoice_id,
    contract_id: first.contract_id,
    gallery_id: first.gallery_id,
    total: 47500,
    deposit: 23750,
  });
  const rows = await db.from("contracts").select("variables").eq("id", second.contract_id).single().throwOnError();
  expect(rows.data.variables).toMatchObject({ TOTAL_FEE: "$475.00", RETAINER: "$237.50", REMAINING: "$237.50" });
  expect((await db.from("client_galleries").select("status,privacy,expires_at").eq("id", first.gallery_id).single()).data).toEqual({
    status: "draft",
    privacy: "client_only",
    expires_at: null,
  });
  const send = vi.fn(async () => Response.json({ id: "gmail-one" }));
  const gmail = { tokens: async () => ({ email: person.email, access_token: "synthetic", refresh_token: null, expiry_date: 0 }), fetch: send };
  const hash = await reviewed(second);
  await expect(deliver({ ...ctx, gmail }, person, second, "approve", 10, hash)).rejects.toThrow();
  vi.stubEnv("BOOKING_SEND", "true");
  await expect(deliver({ ...ctx, gmail }, person, first, "approve", 10, hash)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await Promise.allSettled([
    deliver({ ...ctx, gmail }, person, second, "approve", 10, hash),
    deliver({ ...ctx, gmail }, person, second, "approve", 10, hash),
  ]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(await lookup(db, person.id)).toMatchObject({ state: "accepted" });
  await expect(save(ctx, person, second, f)).rejects.toThrow();
  const summary = await db.from("booking_approval_queue").select("*").eq("inquiry_id", person.id).single().throwOnError();
  expect(summary.data).toMatchObject({ state: "accepted", agreement: "sent", paid: 0, gallery: "draft" });
  expect(summary.data.facts).not.toHaveProperty("internal");
  const released = await db.from("client_sessions").select("booking_review_pending").eq("client_email", person.email).single().throwOnError();
  expect(released.data.booking_review_pending).toBe(false);
  const approved = await db.from(TABLE).select("approved_snapshot").eq("inquiry_id", person.id).single().throwOnError();
  expect(approved.data.approved_snapshot).toMatchObject({
    seconds: 10,
    rate_snapshot: { currency: "USD", duration: 60, zone: "America/Los_Angeles", template_version: 1 },
  });
  const followup = await db.from("invoice_emails").insert({
    invoice_id: first.invoice_id,
    kind: "reminder",
    to_email: person.email,
    idempotency_key: "followup-" + randomUUID(),
    subject: "Reminder",
  });
  expect(followup.error?.message).toContain("booking_managed");
});

it("keeps a managed session unclaimable until approved and holds unknown delivery", async () => {
  const { save, lookup } = await import("@/lib/bookingApprovals/store");
  const { deliver } = await import("@/lib/bookingApprovals/delivery");
  const { data: person } = await db
    .from("inquiries")
    .insert({ name: "Rehearsal", email: "rehearsal@example.org", message: "Synthetic" })
    .select()
    .single()
    .throwOnError();
  const ctx = { db, today: TODAY };
  const f = factsSchema.parse({
    name: person.name,
    packageKey: "graduation:mini",
    location: "Baker Beach",
    date: addCalendarDays(TODAY, 101),
    time: "17:00",
  });
  const saved = await save(ctx, person, null, f);
  expect(saved.total).toBe(32500);
  const claimed = await db.from("client_sessions").update({ client_user_id: randomUUID() }).eq("client_email", person.email).select("id");
  expect(claimed.error).toBeNull();
  expect(claimed.data).toEqual([]);
  const unlock = await db.from("client_sessions").update({ booking_review_pending: false }).eq("client_email", person.email);
  expect(unlock.error?.message).toContain("booking_managed");
  const send = vi.fn(async () => {
    throw new Error("Dropped response");
  });
  const gmail = { tokens: async () => ({ email: person.email, access_token: "synthetic", refresh_token: null, expiry_date: 0 }), fetch: send };
  vi.stubEnv("BOOKING_SEND", "true");
  expect(await deliver({ ...ctx, gmail }, person, saved, "approve", 5, await reviewed(saved))).toBe("unknown");
  const held = (await lookup(db, person.id))!;
  await expect(deliver({ ...ctx, gmail }, person, held, "retry", 5, await reviewed(held))).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
  expect((await db.from("invoice_emails").select("status").eq("invoice_id", saved.invoice_id).single()).data?.status).toBe("sending");
  await confirmSentCopy(held);
});

it("retries a provider rejection once with the same intent and both links", async () => {
  const { save, lookup } = await import("@/lib/bookingApprovals/store");
  const { deliver } = await import("@/lib/bookingApprovals/delivery");
  const { data: person } = await db
    .from("inquiries")
    .insert({ name: "Rehearsal", email: "retry@example.org", message: "Synthetic" })
    .select()
    .single()
    .throwOnError();
  const ctx = { db, today: TODAY };
  const f = factsSchema.parse({
    name: person.name,
    packageKey: "couples:proposal",
    location: "Baker Beach",
    date: addCalendarDays(TODAY, 102),
    time: "17:00",
  });
  const saved = await save(ctx, person, null, f);
  expect(saved.total).toBe(75000);
  const raw: string[] = [];
  const gmail = {
    tokens: async () => ({ email: person.email, access_token: "synthetic", refresh_token: null, expiry_date: 0 }),
    fetch: async (_url: unknown, init?: RequestInit) => {
      raw.push(Buffer.from(JSON.parse(String(init?.body)).raw, "base64url").toString());
      return raw.length === 1 ? Response.json({}, { status: 403 }) : Response.json({ id: "retry-ok" });
    },
  };
  vi.stubEnv("BOOKING_SEND", "true");
  expect(await deliver({ ...ctx, gmail }, person, saved, "approve", 5, await reviewed(saved))).toBe("failed");
  const failed = (await lookup(db, person.id))!;
  expect(await deliver({ ...ctx, gmail }, person, failed, "retry", 5, await reviewed(failed))).toBe("accepted");
  expect(raw).toHaveLength(2);
  for (const msg of raw) {
    expect(msg).toContain("Message-ID: <booking-" + failed.intent + "@soloxsnaps.com>");
    const text = Buffer.from(msg.split("base64\r\n\r\n")[1].split("\r\n--")[0], "base64").toString();
    expect(text).toContain("/contract/");
    expect(text).toContain("/invoice/");
    expect(text).not.toContain("/gallery/");
  }
});

it("links a Gmail confirmation once, recovers a missing history cursor and invalidates the draft on a changed reply", async () => {
  const { sync, save } = await import("@/lib/bookingApprovals/store");
  const tokens = await import("@/lib/gmailTokens");
  const owner = "studio@example.org";
  const gmail = vi
    .spyOn(tokens, "getValidTokens")
    .mockResolvedValue({ email: owner, access_token: "fixture", expiry_date: 0, refresh_token: null });
  vi.stubEnv("BOOKING_AUTO_PREPARE", "true");
  const { data: person } = await db
    .from("inquiries")
    .insert({ name: "Synthetic Client", email: "sync@example.org", message: "Synthetic", session_type: "graduation" })
    .select()
    .single()
    .throwOnError();
  const date = addCalendarDays(TODAY, 103);
  const messages = ["60-minute graduation session at SJSU on " + date + " at 3:30 pm PT with an extra outfit. Total $575.", "That works!"];
  const network = globalThis.fetch;
  let reads = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (["localhost", "127.0.0.1"].includes(url.hostname)) return network(input, options);
    if (url.hostname !== "gmail.googleapis.com" || options?.method === "POST") throw new Error("Outbound request blocked");
    if (url.pathname.endsWith("/history")) return Response.json({}, { status: 404 });
    if (url.pathname.endsWith("/profile")) return Response.json({ emailAddress: owner, historyId: "568" });
    if (url.pathname.endsWith("/messages")) return Response.json({ messages: messages.map((_, i) => ({ id: String(i) })) });
    const id = url.pathname.split("/").at(-1)!;
    const outbound = id === "0";
    reads++;
    return Response.json({
      id,
      threadId: "a",
      internalDate: String(Date.now() + Number(id) * 1000),
      labelIds: [outbound ? "SENT" : "INBOX"],
      payload: {
        mimeType: "text/plain",
        body: { data: Buffer.from(messages[Number(id)]).toString("base64url") },
        headers: [
          { name: "From", value: outbound ? owner : person.email },
          { name: "To", value: outbound ? person.email : owner },
        ],
      },
    });
  });
  try {
    const ctx = { db, today: TODAY };
    const row = await sync(ctx, person, null);
    expect(row).toMatchObject({ state: "ready", total: 57500, deposit: 28750 });
    const repeat = await sync(ctx, person, row);
    expect(repeat.invoice_id).toBe(row.invoice_id);
    expect(reads).toBe(2);
    const manual = await save(ctx, person, row, { ...row.facts!, base: 32500, reason: "Agreed adjustment" });
    messages.push("Can we change the time?");
    const conflict = await sync(ctx, person, manual);
    expect(conflict).toMatchObject({ state: "review", facts: { base: 32500 }, source: { status: "changed" } });
    expect(conflict.revision).toBeGreaterThan(manual.revision);
    expect((await db.from("invoice_emails").select("id").eq("invoice_id", row.invoice_id)).data).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
    gmail.mockRestore();
  }
});

async function confirmSentCopy(row: import("@/lib/bookingApprovals/model").Approval) {
  const tokens = await import("@/lib/gmailTokens");
  const { reconcile } = await import("@/lib/bookingApprovals/delivery");
  const { messageId } = await import("@/lib/bookingApprovals/gmail");
  const { lookup } = await import("@/lib/bookingApprovals/store");
  const gmail = vi
    .spyOn(tokens, "getValidTokens")
    .mockResolvedValue({ email: "studio@example.org", access_token: "fixture", expiry_date: 0, refresh_token: null });
  const network = globalThis.fetch;
  let target = "wrong@example.org";
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (["localhost", "127.0.0.1"].includes(url.hostname)) return network(input, options);
    if (url.hostname !== "gmail.googleapis.com" || options?.method === "POST") throw new Error("Outbound request blocked");
    if (url.pathname.endsWith("/messages")) return Response.json({ messages: [{ id: "sent-copy" }] });
    return Response.json({
      id: "sent-copy",
      labelIds: ["SENT"],
      payload: {
        headers: [
          { name: "Message-ID", value: "<" + messageId(row.intent!) + ">" },
          { name: "To", value: target },
        ],
      },
    });
  });
  try {
    await expect(reconcile({ db, today: TODAY }, row)).rejects.toThrow("did not confirm");
    expect((await lookup(db, row.inquiry_id))?.state).toBe("unknown");
    target = row.recipient;
    await reconcile({ db, today: TODAY }, row);
    expect(await lookup(db, row.inquiry_id)).toMatchObject({ state: "accepted", attempts: 1, gmail_id: "sent-copy" });
  } finally {
    vi.unstubAllGlobals();
    gmail.mockRestore();
  }
}

it("separates two sessions for one client and rejects a conflicting time or stale review", async () => {
  const { save } = await import("@/lib/bookingApprovals/store");
  const { deliver } = await import("@/lib/bookingApprovals/delivery");
  const client = { name: "Two Sessions", email: "sessions@example.org", message: "Synthetic" };
  const {
    data: [first, second],
  } = await db.from("inquiries").insert([client, client]).select().throwOnError();
  const facts = factsSchema.parse({
    name: client.name,
    packageKey: "graduation:standard",
    location: "Baker Beach",
    date: addCalendarDays(TODAY, 104),
    time: "15:00",
  });
  const ctx = { db, today: TODAY };
  vi.stubEnv("BOOKING_SHADOW", "true");
  await expect(save(ctx, first, null, facts)).rejects.toThrow("paused");
  vi.stubEnv("BOOKING_SHADOW", "false");
  const a = await save(ctx, first, null, facts);
  await expect(save(ctx, second, null, { ...facts, time: "15:30" })).rejects.toThrow("overlap");
  const b = await save(ctx, second, null, { ...facts, date: addCalendarDays(facts.date, 1) });
  expect(b.invoice_id).not.toBe(a.invoice_id);
  expect(b.gallery_id).not.toBe(a.gallery_id);
  const send = vi.fn();
  const gmail = { tokens: async () => ({ email: client.email, access_token: "synthetic", refresh_token: null, expiry_date: 0 }), fetch: send };
  vi.stubEnv("BOOKING_SEND", "true");
  await expect(deliver({ ...ctx, gmail }, first, a, "approve", 1, "0".repeat(64))).rejects.toThrow("changed");
  await expect(deliver({ ...ctx, gmail }, { ...first, email: "wrong@example.org" }, a, "approve", 5, await reviewed(a))).rejects.toThrow(
    "changed",
  );
  expect(send).not.toHaveBeenCalled();
});
