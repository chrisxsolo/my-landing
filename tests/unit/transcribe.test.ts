import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/transcribe/route";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => ({ rpc }) }));
const id = "10000000-1111-4111-8111-111111111111";
const request = (audio: Blob | string, cookie = true) => {
  const body = new FormData();
  body.set("audio", audio);
  body.set("context", "a".repeat(300));
  return new NextRequest("https://studio.test/api/transcribe", {
    method: "POST", body, headers: cookie ? { cookie: "admin_session=synthetic" } : {},
  });
};
const pcm = () => new Blob([new Uint8Array(32002)], { type: "audio/pcm" });
const provider = vi.fn();
beforeEach(() => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "synthetic");
  vi.stubEnv("OPENAI_API_KEY", "fixture");
  rpc.mockReset().mockResolvedValue({ data: true }).mockResolvedValueOnce({ data: id });
  vi.stubGlobal("fetch", provider.mockReset().mockResolvedValue(Response.json({ text: "draft" })));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("requires admin access before reading a recording", async () => {
  expect((await POST(request("invalid", false))).status).toBe(401);
  expect(provider).not.toHaveBeenCalled();
});
it("rejects invalid audio and oversized requests before provider work", async () => {
  expect((await POST(request("invalid"))).status).toBe(400);
  for (const type of ["text/html", "audio/mp4", "audio/ogg", "audio/webm", "audio/pcm"]) {
    expect((await POST(request(new Blob(["a"], {type})))).status).toBe(400);
  }
  const large = request("x");
  large.headers.set("content-length", "50000000");
  expect((await POST(large)).status).toBe(413);
  expect(rpc).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
});
it("blocks transcription before provider work when the shared budget is unavailable", async () => {
  rpc.mockReset().mockResolvedValue({ data: null });
  expect((await POST(request(pcm()))).status).toBe(403);
  expect(provider).not.toHaveBeenCalled();
});
it("bills by the actual count of samples and sends only a fixed-format WAV", async () => {
  const response = await POST(request(pcm()));
  expect(await response.json()).toEqual({ text: "draft" });
  expect(rpc).toHaveBeenCalledWith("reserve_site_ai", { p_micros: 200 });
  expect(rpc).toHaveBeenLastCalledWith("settle_site_ai", { p_id: id, p_micros: 200 });
  const body = provider.mock.calls[0][1].body;
  expect(body.get("file").name).toBe("audio.wav");
  const wav = Buffer.from(await body.get("file").arrayBuffer());
  expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
  expect(wav.readUInt32LE(24)).toBe(16000);
  expect(wav.readUInt32LE(40)).toBe(32002);
  expect(body.get("prompt")).toHaveLength(224);
});
it("keeps provider diagnostics private", async () => {
  provider.mockResolvedValue(new Response("private provider details", { status: 401 }));
  const response = await POST(request(pcm()));
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("private provider");
});
