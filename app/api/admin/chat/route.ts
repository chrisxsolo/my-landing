// POST /api/admin/chat
//
// Admin-only general-purpose Claude chat, streamed with the Vercel AI SDK.
// Body (sent by useChat): { conversationId?: string, messages: UIMessage[] }
// Response: an AI SDK UI message stream, read by useChat in ChatTab.
// Failures before the stream starts are JSON: { error: string } + HTTP status.

import { NextRequest, NextResponse } from "next/server";
import { budgetedAnthropicFetch } from "@/lib/ai/budgetedAnthropic";
import { AI_PAUSED } from "@/lib/ai/siteBudget";
import { createAnthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  safeValidateUIMessages,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { requireAdmin } from "@/lib/requireAdmin";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import {
  chatTitleFrom,
  DEFAULT_CHAT_TITLE,
  isFirstUserMessage,
  messageText,
} from "@/lib/adminChat/messages";

export const dynamic = "force-dynamic";

const CHAT_MODEL = "claude-opus-4-7";
const CHAT_MAX_OUTPUT_TOKENS = 64000;
const MESSAGES_TABLE = "chat_messages";
const CONVERSATIONS_TABLE = "chat_conversations";
const STREAM_ERROR_MESSAGE = "Something went wrong. Try again.";

const SYSTEM_PROMPT = `You are a helpful assistant for Chris Solorzano's photography business, Soloxsnaps (soloxsnaps.com). You help with:

- Client management strategy and communication advice
- Business decisions (pricing, packages, policies)
- Content ideas for blog posts, social media, and marketing
- SEO and website strategy
- Booking workflow and client experience improvements
- Any other photography business questions

Chris runs a Bay Area portrait photography business specializing in graduation portraits, family sessions, couples, and events. His main markets are Bay Area universities (UC Berkeley, SJSU, SF State, CSUEB, USF).

Be direct, practical, and conversational. You already know Chris's business context — no need for lengthy disclaimers.`;

type SupabaseServerClient = ReturnType<typeof createSupabaseServerClient>;

type ChatRequest = { conversationId?: string; messages: UIMessage[] };

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

async function parseChatRequest(req: NextRequest): Promise<ChatRequest | string> {
  const body = await req.json().catch(() => null) as
    | { conversationId?: unknown; messages?: unknown }
    | null;
  if (!body) return "Invalid JSON body";
  if (!Array.isArray(body.messages) || body.messages.length === 0) return "messages required";
  if (body.conversationId !== undefined && typeof body.conversationId !== "string") {
    return "conversationId must be a string";
  }

  const validated = await safeValidateUIMessages({ messages: body.messages });
  if (!validated.success) return "messages are not valid chat messages";

  return { conversationId: body.conversationId, messages: validated.data };
}

async function saveMessage(
  sb: SupabaseServerClient,
  conversationId: string,
  role: "user" | "assistant",
  content: string,
) {
  const { error } = await sb
    .from(MESSAGES_TABLE)
    .insert({ conversation_id: conversationId, role, content });
  if (error) console.error(`[admin/chat] ${role} message insert failed:`, error);
}

/** Saves the newest user message; the first one also names the conversation. */
async function saveUserTurn(sb: SupabaseServerClient, conversationId: string, messages: UIMessage[]) {
  const lastUserMessage = messages.findLast(m => m.role === "user");
  if (!lastUserMessage) return;

  const content = messageText(lastUserMessage);
  await saveMessage(sb, conversationId, "user", content);

  if (!isFirstUserMessage(messages)) return;
  const { error } = await sb
    .from(CONVERSATIONS_TABLE)
    .update({ title: chatTitleFrom(content) })
    .eq("id", conversationId)
    .eq("title", DEFAULT_CHAT_TITLE);
  if (error) console.error("[admin/chat] conversation title update failed:", error);
}

export async function POST(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;

  if (!process.env.ANTHROPIC_API_KEY) return jsonError("No API key configured", 500);

  const parsed = await parseChatRequest(req);
  if (typeof parsed === "string") return jsonError(parsed, 400);
  const { conversationId, messages } = parsed;

  const sb = createSupabaseServerClient();
  if (conversationId) await saveUserTurn(sb, conversationId, messages);

  const result = streamText({
    model: createAnthropic({ fetch: budgetedAnthropicFetch })(CHAT_MODEL),
    instructions: SYSTEM_PROMPT,
    messages: await convertToModelMessages(messages),
    maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
    providerOptions: {
      anthropic: {
        thinking: { type: "adaptive" },
      } satisfies AnthropicLanguageModelOptions,
    },
    onEnd: async ({ text }) => {
      if (conversationId && text) await saveMessage(sb, conversationId, "assistant", text);
    },
  });

  // Keep generating when the browser goes away, so onEnd still saves the answer.
  result.consumeStream();

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
      sendReasoning: false,
      onError: error => {
        if (error instanceof Error && error.message.includes(AI_PAUSED)) return AI_PAUSED;
        console.error("[admin/chat] stream error");
        return STREAM_ERROR_MESSAGE;
      },
    }),
  });
}
