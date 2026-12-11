import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/transcribe/route";

const request = (audio: Blob | string, cookie = true) => {
  const body = new FormData();
  body.set("audio", audio);
  body.set("context", "a".repeat(300));
  return new NextRequest("https://studio.test/api/transcribe", {
    method: "POST", body, headers: cookie ? { cookie: "admin_session=synthetic" } : {},
  });
};
const provider = vi.fn();
beforeEach(() => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "synthetic");
  vi.stubEnv("OPENAI_API_KEY", "fixture");
  vi.stubGlobal("fetch", provider.mockReset().mockResolvedValue(Response.json({ text: "draft" })));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("requires admin access before reading a recording", async () => {
  expect((await POST(request("invalid", false))).status).toBe(401);
  expect(provider).not.toHaveBeenCalled();
});
it("rejects invalid audio and oversized requests before provider work", async () => {
  expect((await POST(request("invalid"))).status).toBe(400);
  expect((await POST(request(new Blob(["a"], {type:"text/html"})))).status).toBe(400);
  const large = request("x");
  large.headers.set("content-length", "50000000");
  expect((await POST(large)).status).toBe(413);
  expect(provider).not.toHaveBeenCalled();
});
it.each([["audio/mp4","m4a"],["audio/webm;codecs=opus","webm"],["audio/ogg","ogg"]])("accepts %s", async (type,ext) => {
  const response = await POST(request(new Blob(["audio"], { type })));
  expect(await response.json()).toEqual({ text: "draft" });
  const body = provider.mock.calls[0][1].body;
  expect(body.get("file").name).toBe("audio." + ext);
  expect(body.get("prompt")).toHaveLength(224);
});
it("keeps provider diagnostics private", async () => {
  provider.mockResolvedValue(new Response("private provider details", { status: 401 }));
  const response = await POST(request(new Blob(["audio"], { type: "audio/mp4" })));
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("private provider");
});
