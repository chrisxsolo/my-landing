// Unit checks around the worker: the Gmail allowlist, the copy checks, the
// proposal rule, the admin actions and the pieces shared with existing code.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isAllowedGmailRequest, createGmailFollowUpClient, GmailRequestRefused, gmailThreadUrl } from "@/lib/inquiryFollowUp/gmailClient";
import { buildFollowUpUserPrompt, checkFollowUpCopy } from "@/lib/ai/followUpDraft";
import { applyRowAction, setFollowUpsEnabled } from "@/lib/inquiryFollowUp/adminActions";
import { classifyMessage } from "@/lib/inquiryFollowUp/evidence";
import { replySubject } from "@/lib/inquiryFollowUp/draftWriter";
import { INQUIRY_CONFIRMATION_SUBJECT } from "@/lib/contactEmail";
import { EMAIL_OPERATIONS } from "@/lib/ai/aiUsage";
import { buildRawMessage } from "@/lib/gmailMime";
import { CLIENT, HOUR, ME, T0, createMemoryStore, createWorld, decodeRaw } from "./harness";
import { runFollowUps } from "@/lib/inquiryFollowUp/run";

afterEach(() => { vi.unstubAllGlobals(); });

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf-8");

describe("the Gmail allowlist", () => {
  it("allows reads and exactly one write: creating a draft", () => {
    expect(isAllowedGmailRequest("GET", "/messages?q=x")).toBe(true);
    expect(isAllowedGmailRequest("GET", "/drafts/abc?format=minimal")).toBe(true);
    expect(isAllowedGmailRequest("POST", "/drafts")).toBe(true);
  });

  it.each([
    ["POST", "/messages/send"],
    ["POST", "/drafts/send"],
    ["GET", "/messages/send"],
    ["POST", "/threads/abc/modify"],
    ["POST", "/messages/abc/trash"],
    ["POST", "/drafts/abc"],
    ["PUT", "/drafts/abc"],
    ["DELETE", "/drafts/abc"],
  ])("refuses %s %s", (method, target) => {
    expect(isAllowedGmailRequest(method, target)).toBe(false);
  });

  it("throws before any network call when asked to do something else", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const client = createGmailFollowUpClient("token");
    // A draft id shaped like a send path must still be refused.
    await expect(client.draftExists("send")).rejects.toBeInstanceOf(GmailRequestRefused);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("is the only place in the feature that talks to the network", () => {
    const dir = path.join(ROOT, "lib/inquiryFollowUp");
    const callers = readdirSync(dir).filter((file) => /\bfetch\(/.test(readFileSync(path.join(dir, file), "utf-8")));
    expect(callers).toEqual(["gmailClient.ts"]);
    for (const file of ["app/api/inquiry-follow-ups/worker/route.ts", "app/api/admin/inquiry-follow-ups/route.ts", "lib/ai/followUpDraft.ts"]) {
      expect(read(file)).not.toMatch(/\bfetch\(|gmail\/send|messages\/send/);
    }
  });

  it("links to the thread in the right Google account", () => {
    expect(gmailThreadUrl(ME, "thread-1")).toBe("https://mail.google.com/mail/?authuser=soloxsnaps%40gmail.com#all/thread-1");
  });
});

describe("follow-up copy checks", () => {
  const sarah = { firstName: "Sarah", playbookKey: "graduation" };

  it("accepts the short check-in with one open question", () => {
    expect(checkFollowUpCopy("Hi Sarah,\n\nJust wanted to follow up and see if you're still interested! Would you prefer 30 minutes or a full hour?", sarah)).toEqual([]);
  });

  it.each([
    ["Hi Sarah,\n\nJust wanted to follow up! The session is $425 total", "Repeats a price"],
    ["Hi Sarah,\n\nJust wanted to follow up! My spots are filling up quickly", "Invents urgency"],
    ["Hi Sarah,\n\nJust wanted to follow up! I'm still available May 18th", "Promises availability"],
    ["Hi Sarah,\n\nJust wanted to follow up!\n\nThanks,\nChris", "Ends with a sign-off (the Gmail footer is added once, separately)"],
    ["Hello Sarah,\n\nJust wanted to follow up and see if you're still interested!", 'Does not open with "Hi Sarah,"'],
    ["Hi Sarah,\n\nJust checking in to see if you're still interested!", 'Uses a banned phrase: "just checking in"'],
  ])("flags %j", (draft, issue) => {
    expect(checkFollowUpCopy(draft, sarah)).toContain(issue);
  });

  it("flags a recap that runs long", () => {
    const long = `Hi Sarah,\n\n${"You asked about graduation photos at SFSU in May with your family joining. ".repeat(6)}`;
    expect(checkFollowUpCopy(long, sarah)).toContain("Longer than 60 words");
  });

  it("never lets a surprise proposal be offered a mini or an hour", () => {
    const proposal = { firstName: "Marco", playbookKey: "proposal" };
    expect(checkFollowUpCopy("Hi Marco,\n\nJust wanted to follow up! Would you prefer the 30-minute mini or a full hour?", proposal))
      .toContain("Offers a session length on a surprise proposal");
    expect(checkFollowUpCopy("Hi Marco,\n\nJust wanted to follow up and see if you're still interested! Do you have a date and location in mind for the proposal?", proposal))
      .toEqual([]);
  });

  it("tells the model the proposal rule only for a proposal", () => {
    const base = { firstName: "Marco", inquiryMessage: "I want to propose at Crissy Field", firstReplyText: "What date were you thinking?", rules: [], examplePool: [] };
    expect(buildFollowUpUserPrompt({ ...base, playbookKey: "proposal" })).toContain("Never offer a couples mini session");
    expect(buildFollowUpUserPrompt({ ...base, playbookKey: "couples" })).not.toContain("surprise proposal");
  });

  it("forbids the quote, urgency, availability and a recap in the prompt", () => {
    const prompt = buildFollowUpUserPrompt({ firstName: "Sarah", playbookKey: "graduation", inquiryMessage: "hi", firstReplyText: "Would you prefer 30 minutes or a full hour?", rules: [], examplePool: [] });
    for (const phrase of ["any price or total", "anything urgent or scarce", "any claim about what is available", "a summary of what they asked for", "sign-off"]) {
      expect(prompt).toContain(phrase);
    }
  });
});

describe("classifying Gmail messages", () => {
  const meta = (overrides: Record<string, unknown>, headers: Record<string, string>) => ({
    id: "m1", threadId: "t1", internalDate: String(T0), labelIds: ["INBOX"],
    payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })) },
    ...overrides,
  });

  it("tells a sent reply from a draft, an inbound, an auto-reply and a bounce", () => {
    const kind = (overrides: Record<string, unknown>, headers: Record<string, string>) =>
      classifyMessage(meta(overrides, headers), CLIENT, [ME])?.kind;
    expect(kind({ labelIds: ["SENT"] }, { From: `Chris <${ME}>`, To: CLIENT })).toBe("sent");
    expect(kind({ labelIds: ["DRAFT"] }, { From: ME, To: CLIENT })).toBe("draft");
    expect(kind({ labelIds: ["SENT", "DRAFT"] }, { From: ME, To: CLIENT })).toBe("draft");
    expect(kind({}, { From: `Sarah <${CLIENT}>`, To: ME })).toBe("inbound");
    expect(kind({}, { From: CLIENT, To: ME, Subject: "Out of office" })).toBe("auto_reply");
    expect(kind({}, { From: CLIENT, To: ME, "Auto-Submitted": "auto-replied" })).toBe("auto_reply");
    expect(kind({}, { From: "mailer-daemon@googlemail.com", To: ME })).toBe("bounce");
    expect(kind({ labelIds: ["SENT"] }, { From: ME, To: CLIENT, Subject: INQUIRY_CONFIRMATION_SUBJECT })).toBe("other");
    expect(classifyMessage(meta({ labelIds: ["TRASH"] }, { From: CLIENT }), CLIENT, [ME])).toBeNull();
  });
});

describe("admin actions", () => {
  it("refuses to turn on without Gmail permission to create drafts", async () => {
    const { store, settings } = createMemoryStore([], { enabled: false, enabled_at: null });
    const result = await setFollowUpsEnabled(store, true, T0, false);
    expect(result.ok).toBe(false);
    expect(settings.enabled).toBe(false);
  });

  it("stamps the moment it is turned on, so older replies are never drafted", async () => {
    const { store, settings } = createMemoryStore([], { enabled: false, enabled_at: null });
    await setFollowUpsEnabled(store, true, T0, true);
    expect(settings).toMatchObject({ enabled: true, enabled_at: new Date(T0).toISOString() });
    await setFollowUpsEnabled(store, false, T0 + HOUR, true);
    expect(settings.enabled).toBe(false);
  });

  it("a snoozed lead waits, and an opted-out lead is never drafted", async () => {
    const world = createWorld();
    world.gmail.add({ at: T0 + HOUR, body: "Would you prefer 30 minutes or a full hour?" });
    world.clock.now = T0 + 2 * HOUR;
    await runFollowUps(world.deps, { mode: "live" });

    await applyRowAction(world.store, world.rows[0], "snooze", T0 + 2 * HOUR, 3);
    world.clock.now = T0 + 49 * HOUR;
    await runFollowUps(world.deps, { mode: "live" });
    expect(world.rows[0]).toMatchObject({ status: "waiting", reason: "snoozed" });
    expect(world.gmail.drafts.size).toBe(0);

    await applyRowAction(world.store, world.rows[0], "dismiss", T0 + 50 * HOUR);
    world.clock.now = T0 + 200 * HOUR;
    await runFollowUps(world.deps, { mode: "live" });
    expect(world.rows[0]).toMatchObject({ status: "dismissed", reason: "opted_out" });
    expect(world.gmail.drafts.size).toBe(0);
  });

  it("drafts once the snooze ends", async () => {
    const world = createWorld();
    world.gmail.add({ at: T0 + HOUR, body: "Would you prefer 30 minutes or a full hour?" });
    world.clock.now = T0 + 2 * HOUR;
    await runFollowUps(world.deps, { mode: "live" });
    await applyRowAction(world.store, world.rows[0], "snooze", T0 + 2 * HOUR, 3);
    world.clock.now = T0 + 2 * HOUR + 73 * HOUR;
    await runFollowUps(world.deps, { mode: "live" });
    expect(world.rows[0].status).toBe("drafted");
  });

  it("leaves a lead that already has a draft to Gmail", async () => {
    const world = createWorld();
    world.gmail.add({ at: T0 + HOUR, body: "Would you prefer 30 minutes or a full hour?" });
    world.clock.now = T0 + 49 * HOUR;
    await runFollowUps(world.deps, { mode: "live" });
    const result = await applyRowAction(world.store, world.rows[0], "dismiss", T0 + 50 * HOUR);
    expect(result.ok).toBe(false);
    expect(world.rows[0].status).toBe("drafted");
  });
});

describe("shared pieces", () => {
  it("keeps the acknowledgment subject in step with the contact route", () => {
    expect(read("app/api/contact/route.ts")).toContain(`"${INQUIRY_CONFIRMATION_SUBJECT}"`);
  });

  it("records follow-up drafts as their own usage operation, allowed by the migration", () => {
    expect(EMAIL_OPERATIONS).toContain("follow_up");
    expect(read("supabase/migrations/20261204000001_inquiry_follow_ups.sql")).toContain("'learn', 'follow_up'");
  });

  it("ships switched off and locked to the service role", () => {
    const sql = read("supabase/migrations/20261204000001_inquiry_follow_ups.sql");
    expect(sql).toContain("enabled           boolean not null default false");
    expect(sql).toContain("unique (inquiry_id)");
    expect(sql).toContain("unique (idempotency_key)");
    expect(sql).toContain("revoke all on public.%I from anon, authenticated");
  });

  it("threads a reply on the real Message-ID when one is given", () => {
    const raw = decodeRaw(buildRawMessage({ from: ME, to: CLIENT, subject: "Re: Hi", body: "Hi Sarah,", threadId: "gmail-thread-id", inReplyTo: "<abc@mail.example>" }));
    expect(raw).toContain("In-Reply-To: <abc@mail.example>");
    expect(raw).toContain("References: <abc@mail.example>");
    expect(raw).not.toContain("gmail-thread-id");
  });

  it("prefixes the reply subject once", () => {
    expect(replySubject("Graduation photos")).toBe("Re: Graduation photos");
    expect(replySubject("RE: Graduation photos")).toBe("RE: Graduation photos");
  });
});
