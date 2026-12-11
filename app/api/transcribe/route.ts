import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 30;
const MAX_REQUEST_BYTES = 4_500_000;
const extensions = new Map([["audio/mp4", "m4a"], ["audio/webm", "webm"], ["audio/ogg", "ogg"]]);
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
  const extension = audio instanceof Blob && extensions.get(audio.type.split(";")[0]);
  if (!(audio instanceof Blob) || !audio.size || !extension) return failure("Invalid recording.", 400);
  if (audio.size > MAX_REQUEST_BYTES) return oversized();

  const body = new FormData();
  body.append("file", audio, "audio." + extension);
  body.append("model", "whisper-1");
  body.append("language", "en");
  const context = form?.get("context");
  if (typeof context === "string" && context.trim()) body.append("prompt", context.slice(0, 224));
  return transcribe(body, key);
}

async function transcribe(body: FormData, key: string) {
  try {
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: `Bearer ${key}` }, body,
      signal: AbortSignal.timeout(25_000), redirect: "error",
    });
    if (!response.ok) {
      console.error("[transcribe] Provider returned", response.status);
      return unavailable();
    }
    const result = await response.json();
    return typeof result?.text === "string" ? NextResponse.json({ text: result.text }) : unavailable();
  } catch {
    console.error("[transcribe] Could not read provider response");
    return unavailable();
  }
}
