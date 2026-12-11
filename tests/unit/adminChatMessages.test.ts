import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import {
  chatTitleFrom,
  isFirstUserMessage,
  messageText,
  toUIMessages,
} from "@/lib/adminChat/messages";

const user = (id: string, text: string): UIMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});

describe("messageText", () => {
  it("joins text parts and ignores every other part", () => {
    const message: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [
        { type: "reasoning", text: "thinking it over" },
        { type: "text", text: "Charge $425" },
        { type: "step-start" },
        { type: "text", text: " for the hour." },
      ],
    };
    expect(messageText(message)).toBe("Charge $425 for the hour.");
  });

  it("is empty for a reply that has not produced text yet", () => {
    expect(messageText({ id: "a2", role: "assistant", parts: [] })).toBe("");
  });
});

describe("toUIMessages", () => {
  it("round-trips stored rows through messageText", () => {
    const rows = [
      { id: "1", role: "user" as const, content: "Price a family session?" },
      { id: "2", role: "assistant" as const, content: "Start at $450." },
    ];
    const messages = toUIMessages(rows);
    expect(messages.map(m => [m.id, m.role, messageText(m)])).toEqual([
      ["1", "user", "Price a family session?"],
      ["2", "assistant", "Start at $450."],
    ]);
  });
});

describe("conversation title", () => {
  it("cuts the first message to 60 characters", () => {
    expect(chatTitleFrom("x".repeat(80))).toHaveLength(60);
    expect(chatTitleFrom("Short question")).toBe("Short question");
  });

  it("only the first user message titles a conversation", () => {
    const first = [user("1", "hello")];
    const second = [...first, { id: "2", role: "assistant", parts: [] } as UIMessage, user("3", "more")];
    expect(isFirstUserMessage(first)).toBe(true);
    expect(isFirstUserMessage(second)).toBe(false);
  });
});
