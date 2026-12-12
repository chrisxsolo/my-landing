import { handoffMode, safeReply } from "@/lib/crmOrchestration/policy";
import { generateDraft } from "@/lib/ai/emailOperations";
import { buildRawMessage } from "@/lib/gmailMime";
import { replySubject } from "@/lib/inquiryFollowUp/draftWriter";
import { aiApproved, budgetedCall, DraftHold } from "./draftBudget";
import { checkedReply, draftInput, latestRequest, snapshot } from "./draftContext";
import type { Context } from "./types";

export { budgetStatus } from "./draftBudget";

type Create = (raw: string, threadId: string) => Promise<{ draftId: string; messageId: string }>;

export async function prepareDraft(ctx: Context, inquiryId: number, create: Create): Promise<{ reason?: string; draftId?: string }> {
  try {
    const last = latestRequest(ctx);
    const initial = await snapshot(ctx, inquiryId, last);
    const input = await draftInput(initial, ctx.messages);
    if (ctx.mode === "preview") return { reason: "Would draft" };
    const signature = await ctx.signature();
    if (!signature?.text.trim() || !signature.html.trim()) throw new DraftHold("Check Gmail signature");
    const check = async () => {
      const current = await snapshot(ctx, inquiryId, last);
      if (JSON.stringify(current) !== JSON.stringify(initial)) throw new DraftHold("Booking or availability changed");
      await ctx.guard();
    };
    const result = await generateDraft(input, budgetedCall(ctx, check));
    const body = checkedReply(result, input.latestClientMessage!);
    if (["review", "prepare"].includes(handoffMode()) && !safeReply(body, input.latestClientMessage ?? ""))
      throw new DraftHold("Check booking status before replying");
    if (body.includes(signature.text.trim())) throw new DraftHold("Review signature");
    const raw = buildRawMessage({
      from: ctx.mailbox, to: last.from, subject: replySubject(last.subject), body, signature,
      threadId: ctx.threadId, inReplyTo: last.rfcId, references: last.references,
    });
    await check();
    if (!aiApproved()) throw new DraftHold("Automatic AI is paused");
    const { draftId } = await create(raw, ctx.threadId);
    return { draftId };
  } catch (error) {
    if (error instanceof DraftHold) return { reason: error.message };
    throw error;
  }
}
