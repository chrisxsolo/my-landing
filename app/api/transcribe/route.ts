import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { AI_PAUSED, reserveAi, settleAi } from "@/lib/ai/siteBudget";
import { whisperRecording } from "@/lib/ai/voiceRecording";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 30;
const MAX_REQUEST_BYTES = 4_500_000;
const failure = (error: string, status: number) => NextResponse.json({ error }, { status });
const unavailable = () => failure("Transcription failed. Try again or type your draft.", 502);
const oversized = () => failure("Please use a shorter recording.", 413);

export async function POST(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;
  if (!rateLimit("admin-transcription", 30, 60_000).ok) return failure("Please wait a minute and try again.", 429);
  const key = process.env.OPENAI_API_KEY;
  if (!key) return failure("Transcription is unavailable.", 503);
  if (Number(req.headers.get("content-length")) > MAX_REQUEST_BYTES) return oversized();
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data")) return failure("Expected a recording.", 400);
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || !audio.size || audio.size % 2 || audio.type !== "audio/pcm") {
    return failure("Invalid recording. Refresh the page and try again.", 400);
  }
  if (audio.size > MAX_REQUEST_BYTES) return oversized();

  const body = new FormData();
  const { file, micros } = whisperRecording(audio);
  body.append("file", file, "audio.wav");
  body.append("model", "whisper-1");
  body.append("language", "en");
  const context = form?.get("context");
  if (typeof context === "string" && context.trim()) body.append("prompt", context.slice(0, 224));
  return transcribe(body, key, micros);
}

async function transcribe(body: FormData, key: string, micros: number) {
  const id = await reserveAi(micros);
  if (!id) return failure(AI_PAUSED, 403);
  try {
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: `Bearer ${key}` }, body,
      signal: AbortSignal.timeout(25_000), redirect: "error",
    });
    if (!response.ok) {
      console.error("[transcribe] Provider returned", response.status);
      return unavailable();
    }
    await settleAi(id, micros);
    const result = await response.json();
    return typeof result?.text === "string" ? NextResponse.json({ text: result.text }) : unavailable();
  } catch {
    console.error("[transcribe] Could not read provider response");
    return unavailable();
  }
}
