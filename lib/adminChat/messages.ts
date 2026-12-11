// Shared between the admin chat route and ChatTab.
//
// Chats are stored as plain text rows (chat_messages.role + content), while
// the AI SDK talks in UIMessages made of parts. These helpers are the only
// place that converts between the two, so the route and the page cannot drift.

import type { UIMessage } from "ai";

export const ADMIN_CHAT_API = "/api/admin/chat";

/** Title a conversation carries until its first user message names it. */
export const DEFAULT_CHAT_TITLE = "New Chat";

const CHAT_TITLE_MAX_LENGTH = 60;

export type StoredChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

/** The visible text of a message: its text parts joined, nothing else. */
export function messageText(message: UIMessage): string {
  return message.parts
    .map(part => (part.type === "text" ? part.text : ""))
    .join("");
}

export function toUIMessages(rows: StoredChatMessage[]): UIMessage[] {
  return rows.map(row => ({
    id: row.id,
    role: row.role,
    parts: [{ type: "text", text: row.content }],
  }));
}

export function chatTitleFrom(firstUserText: string): string {
  return firstUserText.slice(0, CHAT_TITLE_MAX_LENGTH);
}

/** True while the conversation holds exactly one user message — the one that titles it. */
export function isFirstUserMessage(messages: UIMessage[]): boolean {
  return messages.filter(m => m.role === "user").length === 1;
}
