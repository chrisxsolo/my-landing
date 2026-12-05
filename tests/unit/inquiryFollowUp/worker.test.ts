// The 48-hour follow-up worker, end to end against synthetic data: a fake
// Gmail at the fetch level, an in-memory store, a hand-moved clock and a fake
// model. No test here touches a real mailbox or makes a paid call.
import { afterEach, describe, expect, it, vi } from "vitest";
import { runFollowUps } from "@/lib/inquiryFollowUp/run";
import { INQUIRY_CONFIRMATION_SUBJECT } from "@/lib/contactEmail";
import { CLIENT, HOUR, ME, T0, createWorld, decodeRaw, inquiry, type World } from "./harness";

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

describe("the 48-hour clock", () => {
  it("writes nothing at 47 hours and one draft at 48", async () => {
    const world = createWorld();
    sendFirstReply(world);

    await runAt(world, REPLY_AT + 47 * HOUR);
    expect(world.rows).toHaveLength(1);
    expect(world.rows[0].status).toBe("waiting");
    expect(world.gmail.drafts.size).toBe(0);
    expect(world.model.calls).toHaveLength(0);

    const summary = await runAt(world, REPLY_AT + 48 * HOUR);
    expect(summary.drafted).toBe(1);
    expect(world.gmail.drafts.size).toBe(1);
    expect(world.rows[0]).toMatchObject({ status: "drafted", gmail_draft_id: "draft-1" });
  });

  it("times the clock from the reply, not from the inquiry", async () => {
    const world = createWorld();
    sendFirstReply(world, T0 + 30 * HOUR);
    await runAt(world, T0 + 60 * HOUR);
    expect(world.rows[0]).toMatchObject({
      status: "waiting",
      first_reply_at: new Date(T0 + 30 * HOUR).toISOString(),
      due_at: new Date(T0 + 78 * HOUR).toISOString(),
    });
  });
});

describe("what counts as a first reply", () => {
  it("does not start the clock for a form submission alone", async () => {
    const world = createWorld();
    await runAt(world, T0 + 72 * HOUR);
    expect(world.rows).toHaveLength(0);
    expect(world.gmail.writes()).toHaveLength(0);
  });

  it("does not start the clock for an unsent draft", async () => {
    const world = createWorld();
    world.gmail.add({ at: REPLY_AT, labels: ["DRAFT"], body: FIRST_REPLY_BODY });
    await runAt(world, T0 + 72 * HOUR);
    expect(world.rows).toHaveLength(0);
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("does not start the clock for the website's form acknowledgment", async () => {
    const world = createWorld();
    world.gmail.add({ at: T0 + 1000, subject: INQUIRY_CONFIRMATION_SUBJECT, threadId: "thread-ack" });
    await runAt(world, T0 + 72 * HOUR);
    expect(world.rows).toHaveLength(0);
  });

  it("records the reply's message id, thread id, timestamp and recipient", async () => {
    const world = createWorld();
    const reply = sendFirstReply(world);
    await runAt(world, REPLY_AT + HOUR);
    expect(world.rows[0]).toMatchObject({
      first_reply_message_id: reply.id,
      first_reply_thread_id: "thread-reply",
      first_reply_at: new Date(REPLY_AT).toISOString(),
      recipient: CLIENT,
      idempotency_key: `101:${reply.id}`,
    });
  });
});

describe("a standalone initial reply", () => {
  it("drafts in the client's own thread, not the website notification thread", async () => {
    const world = createWorld();
    world.gmail.add({
      at: T0 + 2000, threadId: "thread-notification", from: "SoloXSnaps <hello@soloxsnaps.com>", to: ME,
      subject: "New inquiry from Sarah Chen - Graduation", labels: ["INBOX"],
    });
    const reply = sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);

    const [write] = world.gmail.writes();
    const payload = JSON.parse(write.body ?? "{}") as { message: { threadId: string; raw: string } };
    expect(payload.message.threadId).toBe("thread-reply");
    const raw = decodeRaw(payload.message.raw);
    expect(raw).toContain(`To: ${CLIENT}`);
    expect(raw).toContain("Subject: Re: Graduation photos at SFSU");
    expect(raw).toContain(`In-Reply-To: <${reply.id}@mail.example>`);
  });
});

describe("re-checking at 48 hours", () => {
  it("skips when the client replied in the same thread", async () => {
    const world = createWorld();
    sendFirstReply(world);
    world.gmail.add({ at: REPLY_AT + 5 * HOUR, from: CLIENT, to: ME, labels: ["INBOX"] });
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason: "client_replied" });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("skips when the client replied on another thread", async () => {
    const world = createWorld();
    sendFirstReply(world);
    world.gmail.add({ at: REPLY_AT + 20 * HOUR, threadId: "thread-new-email", from: `Sarah Chen <${CLIENT}>`, to: ME, subject: "Quick question", labels: ["INBOX"] });
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason: "client_replied" });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("skips when Chris already followed up, but not for an addendum minutes later", async () => {
    const followed = createWorld();
    sendFirstReply(followed);
    followed.gmail.add({ at: REPLY_AT + 30 * HOUR, threadId: "thread-other" });
    await runAt(followed, REPLY_AT + 48 * HOUR);
    expect(followed.rows[0]).toMatchObject({ status: "skipped", reason: "already_followed_up" });

    const addendum = createWorld();
    sendFirstReply(addendum);
    addendum.gmail.add({ at: REPLY_AT + 5 * 60_000 });
    await runAt(addendum, REPLY_AT + 48 * HOUR);
    expect(addendum.rows[0].status).toBe("drafted");
  });

  it("catches a reply that lands while the copy is being written", async () => {
    const world = createWorld();
    sendFirstReply(world);
    const writeCopy = world.deps.writeCopy;
    world.deps.writeCopy = async (lead, text) => {
      const copy = await writeCopy(lead, text);
      world.gmail.add({ at: world.clock.now, from: CLIENT, to: ME, labels: ["INBOX"] });
      return copy;
    };
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.gmail.drafts.size).toBe(0);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason: "client_replied", claim_token: null });
  });

  it.each([
    ["booked", { deposit_paid_at: new Date(T0 + 10 * HOUR).toISOString() }, "booked"],
    ["booking confirmed", { booking_confirmed: true }, "booked"],
    ["invoice sent", { invoice_sent_at: new Date(T0 + 10 * HOUR).toISOString() }, "booking_in_progress"],
    ["declined", { status: "not_interested" }, "closed"],
    ["archived", { status: "archived" }, "closed"],
    ["requested date passed", { date_in_mind: "2026-12-02" }, "date_passed"],
    ["past its session date", { session_date: "2026-12-02" }, "date_passed"],
  ])("skips a lead that is %s by 48 hours", async (_label, change, reason) => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + HOUR);
    Object.assign(world.inquiries[0], change);
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("still drafts for a lead whose session date is only the date they asked for", async () => {
    // session_date is filled from the requested date before anyone books.
    const world = createWorld({ inquiries: [inquiry({ date_in_mind: "December 17, 2026", session_date: "2026-12-17" })] });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows[0].status).toBe("drafted");
    expect(world.gmail.drafts.size).toBe(1);
  });

  it("never tracks a lead that was already booked or expired when first seen", async () => {
    const world = createWorld({ inquiries: [inquiry({ date_in_mind: "2026-11-20", created_at: new Date(T0).toISOString() })] });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows).toHaveLength(0);
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("skips a bounced reply", async () => {
    const world = createWorld();
    sendFirstReply(world);
    world.gmail.add({ at: REPLY_AT + 60_000, from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", to: ME, subject: "Delivery Status Notification (Failure)", labels: ["INBOX"] });
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason: "bounced" });
  });
});

describe("review cases are flagged, never drafted blindly", () => {
  it("holds an auto-reply for review", async () => {
    const world = createWorld();
    sendFirstReply(world);
    world.gmail.add({ at: REPLY_AT + 60_000, from: CLIENT, to: ME, subject: "Automatic reply: Graduation photos at SFSU", labels: ["INBOX"], headers: { "Auto-Submitted": "auto-replied" } });
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "needs_review", reason: "auto_reply" });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("holds an ambiguous match: the reply sits in a conversation older than the inquiry", async () => {
    const world = createWorld();
    world.gmail.add({ at: T0 - 40 * 24 * HOUR, from: CLIENT, to: ME, labels: ["INBOX"], subject: "Gallery question" });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "needs_review", reason: "ambiguous_match" });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("holds an ambiguous match: the client has an earlier booking in progress", async () => {
    const earlier = inquiry({ id: 55, created_at: new Date(T0 - 20 * 24 * HOUR).toISOString(), status: "responded", deposit_paid_at: new Date(T0 - 15 * 24 * HOUR).toISOString() });
    const world = createWorld({ inquiries: [inquiry(), earlier] });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    const row = world.rows.find((r) => r.inquiry_id === 101);
    expect(row).toMatchObject({ status: "needs_review", reason: "ambiguous_match" });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("never writes over a draft Chris already has in the thread", async () => {
    const world = createWorld();
    sendFirstReply(world);
    const manual = world.gmail.add({ at: REPLY_AT + 40 * HOUR, labels: ["DRAFT"], body: "my own words" });
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "needs_review", reason: "existing_draft" });
    expect(world.gmail.writes()).toHaveLength(0);
    expect(world.gmail.mail.find((m) => m.id === manual.id)?.body).toBe("my own words");
  });

  it("tracks only the newest inquiry when a client submits the form twice", async () => {
    const second = inquiry({ id: 102, created_at: new Date(T0 + 10 * 60_000).toISOString() });
    const world = createWorld({ inquiries: [inquiry(), second] });
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    expect(world.gmail.drafts.size).toBe(1);
    expect(world.rows.find((r) => r.inquiry_id === 102)?.status).toBe("drafted");
    expect(world.rows.find((r) => r.inquiry_id === 101)).toMatchObject({ status: "skipped", reason: "newer_inquiry" });
  });
});

describe("at most one draft per inquiry", () => {
  it("a second run creates nothing new", async () => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    await runAt(world, REPLY_AT + 49 * HOUR);
    await runAt(world, REPLY_AT + 72 * HOUR);
    expect(world.gmail.drafts.size).toBe(1);
    expect(world.rows).toHaveLength(1);
    expect(world.model.calls).toHaveLength(1);
  });

  it("two runs racing each other create one draft and one row", async () => {
    const world = createWorld();
    sendFirstReply(world);
    world.clock.now = REPLY_AT + 48 * HOUR;
    await Promise.all([
      runFollowUps(world.deps, { mode: "live" }),
      runFollowUps(world.deps, { mode: "live" }),
    ]);
    expect(world.rows).toHaveLength(1);
    expect(world.gmail.drafts.size).toBe(1);
  });

  it("a row that lost its Gmail draft id is not drafted twice", async () => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + 48 * HOUR);
    // Simulates a crash after Gmail accepted the draft but before the row saved.
    Object.assign(world.rows[0], { status: "waiting", gmail_draft_id: null, gmail_draft_message_id: null });
    await runAt(world, REPLY_AT + 49 * HOUR);
    expect(world.gmail.drafts.size).toBe(1);
    expect(world.rows[0]).toMatchObject({ status: "needs_review", reason: "existing_draft" });
  });
});

describe("a conversation that goes quiet after a back-and-forth", () => {
  const CLIENT_AT = REPLY_AT + 5 * HOUR;
  const ANSWER_AT = REPLY_AT + 20 * HOUR;
  const ANSWER_BODY = "Hi Sarah,\n\nYes, weekends work!\n\nWould Saturday the 12th or Sunday the 13th be better?";
  const clientReplies = (world: World) =>
    world.gmail.add({ at: CLIENT_AT, from: CLIENT, to: ME, labels: ["INBOX"] });
  const chrisAnswers = (world: World) => world.gmail.add({ at: ANSWER_AT, body: ANSWER_BODY });

  it("restarts the 48 hours from Chris's answer to the client", async () => {
    const world = createWorld();
    sendFirstReply(world);
    await runAt(world, REPLY_AT + HOUR);
    clientReplies(world);
    await runAt(world, CLIENT_AT + HOUR);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason: "client_replied" });

    const answer = chrisAnswers(world);
    await runAt(world, ANSWER_AT + HOUR);
    expect(world.rows).toHaveLength(1);
    expect(world.rows[0]).toMatchObject({
      status: "waiting", reason: null, first_reply_message_id: answer.id,
      first_reply_at: new Date(ANSWER_AT).toISOString(), due_at: new Date(ANSWER_AT + 48 * HOUR).toISOString(),
    });

    await runAt(world, ANSWER_AT + 47 * HOUR);
    expect(world.gmail.drafts.size).toBe(0);
    await runAt(world, ANSWER_AT + 48 * HOUR);
    expect(world.rows[0].status).toBe("drafted");
    expect(world.gmail.drafts.size).toBe(1);
  });

  it("writes the draft from the answer, not from the first reply", async () => {
    const world = createWorld();
    sendFirstReply(world);
    clientReplies(world);
    chrisAnswers(world);
    await runAt(world, ANSWER_AT + 48 * HOUR);
    expect(world.rows[0].status).toBe("drafted");
    expect(JSON.stringify(world.model.calls[0])).toContain("Saturday the 12th");
  });

  it("stays out while the client's message is still unanswered", async () => {
    const world = createWorld();
    sendFirstReply(world);
    clientReplies(world);
    await runAt(world, CLIENT_AT + 72 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason: "client_replied" });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("does not draft when the client answers again", async () => {
    const world = createWorld();
    sendFirstReply(world);
    clientReplies(world);
    chrisAnswers(world);
    await runAt(world, ANSWER_AT + HOUR);
    world.gmail.add({ at: ANSWER_AT + 3 * HOUR, from: CLIENT, to: ME, labels: ["INBOX"] });
    await runAt(world, ANSWER_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason: "client_replied" });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("does not draft when Chris has already nudged after his answer", async () => {
    const world = createWorld();
    sendFirstReply(world);
    clientReplies(world);
    chrisAnswers(world);
    world.gmail.add({ at: ANSWER_AT + 30 * HOUR, body: "Just checking in!" });
    await runAt(world, ANSWER_AT + 48 * HOUR);
    expect(world.rows[0]).toMatchObject({ status: "skipped", reason: "already_followed_up" });
    expect(world.gmail.drafts.size).toBe(0);
  });
});
