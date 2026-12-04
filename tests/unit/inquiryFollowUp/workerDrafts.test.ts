// The follow-up worker after a draft exists, plus the switch, preview and
// no-send proof. Same synthetic world as worker.test.ts: a fake
// Gmail at the fetch level, an in-memory store, a hand-moved clock and a fake
// model. No test here touches a real mailbox or makes a paid call.
import { afterEach, describe, expect, it, vi } from "vitest";
import { runFollowUps } from "@/lib/inquiryFollowUp/run";
import { CLIENT, HOUR, ME, SIGNATURE_TEXT, T0, createWorld, decodeRaw, type World } from "./harness";

afterEach(() => { vi.unstubAllGlobals(); });

const REPLY_AT = T0 + HOUR;
const FIRST_REPLY_BODY = "Hi Sarah,\n\nThank you so much for reaching out! My graduation sessions start at $325 for a 30-minute mini, or $425 for a 1-hour session\n\nWould you prefer 30 minutes or a full hour?";

/** Chris's real first reply, in its own thread, in Gmail Sent. */
function sendFirstReply(world: World, at = REPLY_AT) {
  return world.gmail.add({ at, threadId: "thread-reply", body: FIRST_REPLY_BODY });
}

async function runAt(world: World, at: number) {
  world.clock.now = at;
  return runFollowUps(world.deps, { mode: "live" });
}

describe("a draft that goes stale", () => {
  it("is flagged when the client replies after it was written, and is left untouched", async () => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    const writesBefore = world.gmail.writes().length;

    world.gmail.add({ at: REPLY_AT + 50 * HOUR, from: CLIENT, to: ME, labels: ["INBOX"] });
    const summary = await runAt(world, REPLY_AT + 51 * HOUR);

    expect(summary.stale).toBe(1);
    expect(world.rows[0]).toMatchObject({ status: "stale", reason: "client_replied" });
    expect(world.rows[0].stale_at).toBe(new Date(REPLY_AT + 51 * HOUR).toISOString());
    expect(world.gmail.drafts.size).toBe(1);
    expect(world.gmail.writes()).toHaveLength(writesBefore);
  });

  it("is flagged when the lead books, even with the switch off", async () => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    world.settings.enabled = false;
    world.inquiries[0].booking_confirmed = true;
    await runAt(world, REPLY_AT + 60 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "stale", reason: "booked" });
  });

  it("is recorded as sent or discarded once Chris deals with it in Gmail", async () => {
    const sent = createWorld();
    sendFirstReply(sent);
    await runAt(sent, REPLY_AT + 48 * HOUR);
    sent.gmail.sendDraftByHand("draft-1", REPLY_AT + 49 * HOUR);
    await runAt(sent, REPLY_AT + 50 * HOUR);
    expect(sent.rows[0].status).toBe("sent");

    const discarded = createWorld();
    sendFirstReply(discarded);
    await runAt(discarded, REPLY_AT + 48 * HOUR);
    discarded.gmail.deleteDraftByHand("draft-1");
    await runAt(discarded, REPLY_AT + 50 * HOUR);
    expect(discarded.rows[0].status).toBe("discarded");
    expect(discarded.gmail.drafts.size).toBe(0);
  });
});

describe("the draft itself", () => {
  it("is addressed to the client, in Chris's voice, with the Gmail footer exactly once", async () => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    const raw = decodeRaw([...world.gmail.drafts.values()][0].raw);
    const plain = raw.split("Content-Type: text/plain; charset=UTF-8")[1].split("Content-Type: text/html")[0];
    const html = raw.split("Content-Type: text/html; charset=UTF-8")[1];

    expect(plain).toContain("Hi Sarah,");
    expect(plain).toContain("Would you prefer 30 minutes or a full hour?");
    expect(plain.split(SIGNATURE_TEXT)).toHaveLength(2);
    expect(html.split(SIGNATURE_TEXT)).toHaveLength(2);
    expect(raw).not.toMatch(/thanks,\s*chris/i);
    expect(raw).not.toContain("$");
  });

  it("strips a sign-off the model added, so the footer still appears once", async () => {
    const world = createWorld({ copy: "Hi Sarah,\n\nJust wanted to follow up and see if you're still interested!\n\nThanks,\nChris" });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    const raw = decodeRaw([...world.gmail.drafts.values()][0].raw);
    expect(raw).not.toMatch(/thanks,\s*chris/i);
    expect(world.rows[0].draft_body).toBe("Hi Sarah,\n\nJust wanted to follow up and see if you're still interested!");
  });

  it("is given Chris's first reply and told to carry one open question forward", async () => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    const [call] = world.model.calls;
    expect(call.userPrompt).toContain("Would you prefer 30 minutes or a full hour?");
    expect(call.userPrompt).toContain("carry forward that ONE question");
    expect(call.system.volatile).toContain("voice only");
  });

  it("holds copy that repeats the quote for review instead of writing it to Gmail", async () => {
    const world = createWorld({ copy: "Hi Sarah,\n\nJust wanted to follow up! The 1-hour session is $425, and spots are filling up fast" });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.gmail.drafts.size).toBe(0);
    expect(world.rows[0]).toMatchObject({ status: "needs_review", reason: "copy_failed_checks" });
    expect(world.rows[0].detail).toContain("Repeats a price");
    // Held until Chris acts: the next tick must not bill another model call.
    await runAt(world, REPLY_AT + 49 * HOUR);
    expect(world.model.calls).toHaveLength(1);
  });

  it("writes no draft when the Gmail footer cannot be read", async () => {
    const world = createWorld();
    sendFirstReply(world);
    world.deps.signature = async () => null;
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.gmail.drafts.size).toBe(0);
    expect(world.model.calls).toHaveLength(0);
    expect(world.rows[0]).toMatchObject({ status: "waiting", attempts: 0, claim_token: null });
  });
});

describe("the switch, preview and backfill", () => {
  it("does nothing while the switch is off", async () => {
    const world = createWorld({ settings: { enabled: false, enabled_at: null } });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows).toHaveLength(0);
    expect(world.gmail.requests).toHaveLength(0);
  });

  it("never backfills a reply sent before the switch was turned on", async () => {
    const world = createWorld({ settings: { enabled: true, enabled_at: new Date(REPLY_AT + 10 * HOUR).toISOString() } });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows).toHaveLength(0);
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("previews older leads without writing a row, a draft or calling the model", async () => {
    const world = createWorld({ settings: { enabled: false, enabled_at: null } });
    sendFirstReply(world);
    world.clock.now = REPLY_AT + 48 * HOUR;
    const summary = await runFollowUps(world.deps, { mode: "preview" });
    expect(summary.items).toEqual([expect.objectContaining({ inquiryId: 101, outcome: "would_draft", backfill: true })]);
    expect(world.rows).toHaveLength(0);
    expect(world.gmail.writes()).toHaveLength(0);
    expect(world.model.calls).toHaveLength(0);
    expect(world.settings.last_run_at).toBeNull();
  });

  it("drafts one older lead only when Chris asks for it by hand", async () => {
    const world = createWorld({ settings: { enabled: false, enabled_at: null } });
    sendFirstReply(world);
    world.clock.now = REPLY_AT + 48 * HOUR;
    await runFollowUps(world.deps, { mode: "live", approveInquiryId: 101 });
    expect(world.gmail.drafts.size).toBe(1);
    expect(world.rows[0]).toMatchObject({ status: "drafted", approved_at: new Date(REPLY_AT + 48 * HOUR).toISOString() });
  });

  it("will not redo a lead that is already finished, even when asked by hand", async () => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    world.gmail.sendDraftByHand("draft-1", REPLY_AT + 49 * HOUR);
    await runAt(world, REPLY_AT + 50 * HOUR);
    const summary = await runFollowUps(world.deps, { mode: "live", approveInquiryId: 101 });
    expect(summary.errors[0]).toContain("already has a follow-up (sent)");
    expect(world.rows[0].status).toBe("sent");
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("reports a missing Gmail permission instead of failing the lead", async () => {
    const world = createWorld();
    sendFirstReply(world);
    world.gmail.revokeDraftScope();
    const summary = await runAt(world, REPLY_AT + 48 * HOUR);
    expect(summary.errors[0]).toContain("permission to create drafts");
    expect(world.rows[0]).toMatchObject({ status: "waiting", attempts: 0, claim_token: null });
  });
});

describe("the worker never sends", () => {
  it("makes exactly one Gmail write across a full lifecycle, and it is drafts.create", async () => {
    const world = createWorld();
    sendFirstReply(world);
    for (const hours of [1, 24, 47, 48, 49, 60]) await runAt(world, REPLY_AT + hours * HOUR);
    world.gmail.add({ at: REPLY_AT + 61 * HOUR, from: CLIENT, to: ME, labels: ["INBOX"] });
    await runAt(world, REPLY_AT + 62 * HOUR);

    const writes = world.gmail.writes();
    expect(writes).toHaveLength(1);
    expect(writes[0].method).toBe("POST");
    expect(new URL(writes[0].url).pathname).toBe("/gmail/v1/users/me/drafts");
    // settings/sendAs is the read-only signature lookup; a send endpoint ends in /send.
    expect(world.gmail.requests.some((r) => /\/send$/i.test(new URL(r.url).pathname))).toBe(false);
    expect(world.gmail.requests.some((r) => /modify|trash|delete/i.test(new URL(r.url).pathname))).toBe(false);
  });
});
