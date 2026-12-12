import { type NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { actions, filters, operations } from "@/lib/crmOrchestration/admin";
import { handoffMode } from "@/lib/crmOrchestration/policy";
import { configuration } from "@/lib/inboxAssistant/auth";
import { db } from "@/lib/inboxAssistant/store";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control":"private, no-store" } });
function unavailable() {
  console.error("[crm] operations store unavailable");
  return json({ error:"Could not verify operations. Refresh before making changes." },503);
}
export async function GET(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;
  const parsed = filters.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return json({ error:"Check the run filters." },400);
  try {
    return json(await operations(parsed.data));
  } catch { return unavailable(); }
}
export async function POST(req: NextRequest) {
  const deny = requireAdmin(req);
  if (deny) return deny;
  if (req.headers.get("origin") !== req.nextUrl.origin || req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return json({error:"Use Studio to make changes."},403);
  const body = await req.text();
  if (body.length > 512) return json({error:"Invalid control."},400);
  const parsed = actions.safeParse(await new Response(body).json().catch(()=>null));
  if (!parsed.success) return json({ error:"Invalid control." },400);
  const config = configuration();
  if (handoffMode() === "off" || !config) return json({ error:"Automation is off or unavailable." },409);
  try {
    const { data } = await db().rpc("crm_control",{ p_action:{ ...parsed.data, mailbox:config.mailbox } }).throwOnError();
    return data === true ? json({ ok:true }) : json({ error:"The record changed or this action is unavailable. Refresh the queue." },409);
  } catch { return unavailable(); }
}
