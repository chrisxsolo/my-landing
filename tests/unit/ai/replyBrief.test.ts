import { describe, expect, it } from "vitest";
import { buildThreadDigest, renderThreadDigest } from "@/lib/ai/threadDigest";
import { buildEmailContext } from "@/lib/ai/buildEmailContext";
import { buildGenerateUserPrompt } from "@/lib/ai/emailPrompt";
import { AVAILABILITY, NOW, inquiry, message } from "./fixtures";

describe("reply guidance", () => {
  it("retains distinct asks across follow-ups, without quoted history or other bookings", () => {
    const messages = [
      { ...message("Do you shoot weddings?", false, 2), threadId: "old" },
      { ...message("Can we bring a dog?", false, 3), threadId: "new" },
      { ...message("Can we bring a dog? Where should we park?", false, 1), threadId: "new" },
      { ...message("Thank you!\nOn Tuesday Chris wrote:\nWhat time works?", false, 0), threadId: "new" },
    ];
    const digest = buildThreadDigest(messages.reverse(), NOW);
    expect(digest.openQuestions).toEqual(["Can we bring a dog?", "Where should we park?"]);
    expect(digest.awaitingChrisReply).toBe(true);
    expect(renderThreadDigest(digest).join(" ")).not.toContain("Where should we park?");
  });

  it("never replays a form or answered question after Chris replies", () => {
    const messages = [message("Can we bring a dog?", false, 3), message("Yes! What day works?", true, 2)];
    const context = buildEmailContext({
      inquiry: inquiry({ message: "Original form request" }), messages,
      threadLoaded: true, availability: AVAILABILITY, now: NOW,
    });
    expect(context.thread.digest.openQuestions).toEqual([]);
    const prompt = buildGenerateUserPrompt({ context, latestClientMessage: null, threadText: "Yes! What day works?" });
    expect(prompt).not.toContain("Original form request");
    expect(prompt).toContain("waiting");
    expect(prompt).toContain("Example");
  });

  it("does not treat a courtesy close as a late reply", () => {
    const digest = buildThreadDigest([message("Here are the photos.", true, 9), message("Thank you!", false, 7)], NOW);
    expect(digest.awaitingChrisReply).toBe(false);
    expect(renderThreadDigest(digest).join(" ")).not.toMatch(/apologising/);
  });
});

it("does not revive questions the client explicitly withdrew", () => {
  const digest = buildThreadDigest([
    message("How much is parking?", false, 2),
    message("Never mind, I figured it out. Thanks!", false, 1),
  ], NOW);
  expect(digest.openQuestions).toEqual([]);
  expect(digest.awaitingChrisReply).toBe(false);
});

it("retains a new question after withdrawing a previous one", () => {
  const digest = buildThreadDigest([
    message("Do we need a permit?", false, 2),
    message("Disregard my last email. Can we meet at noon?", false, 1),
  ], NOW);
  expect(digest.openQuestions).toEqual(["Can we meet at noon?"]);
});

it("keeps historical evidence separate from the conversation used for the reply", async () => {
  const { getReplyContext } = await import("@/app/admin/conversation/[id]/replyContext");
  const messages = ["one", "two"].map((id, i) => ({
    id, threadId: id, timestamp: i + 1, isMe: false, snippet: "Preview?",
    from: "casey@example.org", to: "studio@example.org", fromName: "Casey", subject: "", date: "",
  }));
  const { brief, payload } = getReplyContext(messages, { two: "Can we meet at noon?" }, true, "Casey");
  expect(brief).toMatchObject({ status: "reply", complete: false, questions: ["Can we meet at noon?"] });
  expect(payload.thread_context).not.toContain("Preview?");
  expect(payload.thread_messages).toHaveLength(2);
  expect(payload.thread_loaded).toBe(false);
  expect(payload.latest_message_body).toBe("Can we meet at noon?");
});
