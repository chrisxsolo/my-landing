import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { requireAdmin } from "@/lib/requireAdmin";
import { GET, POST } from "@/app/api/admin/ai-operations/route";
import { health, publicBooking } from "@/lib/crmOrchestration/admin";
vi.mock("@/lib/requireAdmin", () => ({ requireAdmin: vi.fn(() => null) }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
const origin = "https://example.org";
const request = (action: object, from = origin) => new NextRequest(origin, { method:"POST",
  headers:{ origin:from, "content-type":"application/json" }, body: JSON.stringify(action) });

it("denies unauthenticated reads and writes and requires same-origin JSON",async () => {
  vi.mocked(requireAdmin).mockReturnValueOnce(new Response(null,{ status:401 }) as never);
  expect((await GET(new NextRequest(origin))).status).toBe(401);
  vi.mocked(requireAdmin).mockReturnValueOnce(new Response(null,{ status:401 }) as never);
  expect((await POST(request({}))).status).toBe(401);
  expect((await POST(request({ action:"pause",paused:true },"https://other.example"))).status).toBe(403);
});
it("rejects unscoped replays, writes while disabled, invalid filters and permission escalation",async () => {
  for (const action of [{ action:"send" }, { action:"pause",paused:true,prompt:"issue" },
    { action:"retry",id:"all" },{ action:"role",role:"send",enabled:true }]) expect((await POST(request(action))).status).toBe(400);
  expect((await GET(new NextRequest(origin+"?inquiry=-2"))).status).toBe(400);
  expect((await GET(new NextRequest(origin+"?page=1&role=payment"))).status).toBe(400);
  expect((await POST(request({action:"pause",paused:false}))).status).toBe(409);
});
it("never infers health from flags alone",() => {
  const now = new Date().toISOString();
  const info = { enabled:true, configured:true, live:true, paused:false, sync:now, heartbeat:now, success:now, failed:0, issue:false };
  expect(health(info)).toBe("Healthy");
  expect(health({ ...info,heartbeat:null })).toBe("Unknown");
  expect(health({ ...info,paused:true })).toBe("Paused");
  expect(health({ ...info,configured:false })).toBe("Not configured");
  for (const patch of [{failed:1},{sync:null},{heartbeat:"2020-01-01"},{success:null},{issue:true}])
    expect(health({ ...info,...patch })).toBe("Degraded");
});
it("only compares matching source versions, omitting owner notes, excerpts and addresses",() => {
  const candidate = { date:"2028-01-01",time:"16:00",location:"Campus",packageKey:"graduation:standard",internal:"private" };
  const a = { revision:3, invoice_id:null,contract_id:null,gallery_id:null,source:{hash:"abc",candidate,email:"private",evidence:["private"]},
    facts:{...candidate,notes:"private",time:"15:00"} };
  const result = publicBooking(a, "abc");
  expect(result.extracted?.time).toBe("16:00");
  expect(result.saved?.time).toBe("15:00");
  expect(JSON.stringify(result)).not.toContain("private");
  expect(publicBooking(a,"def").extracted).toBeNull();
});
it("accepts only scoped binary owner labels with no client content or privileges",async()=>{
  const id = crypto.randomUUID();
  const label = { action:"label",id,correct:false };
  expect((await POST(request(label))).status).toBe(409);
  for (const input of [{ ...label,correct:"yes" },{ ...label,reason:"private" },{ ...label,mailbox:"other" }])
    expect((await POST(request(input))).status).toBe(400);
});
it("filters on studio dates across both Pacific clock changes",async()=>{
  const { runDay }=await import("@/lib/crmOrchestration/admin");
  expect(runDay("2027-03-14")).toBe("2027-03-14T08:00:00.000Z");
  expect(runDay("2027-03-14",1)).toBe("2027-03-15T07:00:00.000Z");
  expect(runDay("2027-11-07",1)).toBe("2027-11-08T08:00:00.000Z");
});
