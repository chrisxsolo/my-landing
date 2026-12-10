// The strip only the signed-in photographer sees across a contract page: what
// they are looking at and, on a practice contract, the way into and out of
// practising as its client. A client never receives this.

import { rehearsalQuery } from "@/lib/contracts/constants";
import { G } from "@/lib/portalTheme";

/**
 * draft: not sent yet. preview: an issued contract, shown without the signing
 * steps. practice_preview: the same, on a practice contract that can still be
 * signed. rehearsal: practising as that contract's client. rehearsal_expired:
 * the same, on a link that has stopped working for a client.
 */
export type PhotographerMode = "draft" | "preview" | "practice_preview" | "rehearsal" | "rehearsal_expired";

const NOTES: Record<PhotographerMode, string> = {
  draft: "Draft preview. Only you can open this; the client's link starts working when the contract is sent.",
  preview: "You are signed in as the photographer. This is what the client sees, without the signing steps; your visit is not counted as theirs.",
  practice_preview: "You are signed in as the photographer, so the signing steps are hidden and your visit is not counted. This is a practice contract: practising as the client emails a real code to your own inbox and records the signature on this practice contract only.",
  rehearsal: "Practising as the client. What you do here is recorded on this practice contract only.",
  rehearsal_expired: "Practising as the client. A client's link stops working after a while, and this one has. To practise signing, choose More, then Replace client link, on the contract in your admin.",
};

const LINK_STYLE = { color: G.paperText, border: `1px solid ${G.paperText}` } as const;

function ModeLink({ href, children }: { href: string; children: string }) {
  return <a href={href} className="mx-auto mt-2 block w-fit rounded-full px-4 py-2 font-semibold underline-offset-2 hover:bg-white/10 hover:underline sm:ml-2 sm:mt-0 sm:inline-block sm:py-1.5" style={LINK_STYLE}>{children}</a>;
}

/** `path` is this contract's own page, without a query. */
export function PhotographerNote({ mode, path }: { mode: PhotographerMode; path: string }) {
  return (
    <p role="note" className="sxs-no-print px-4 py-2 text-center text-xs font-semibold leading-relaxed" style={{ background: G.dark, color: G.paperText }}>
      {NOTES[mode]}
      {mode === "practice_preview" && <ModeLink href={`${path}${rehearsalQuery(true)}`}>Practice as client</ModeLink>}
      {(mode === "rehearsal" || mode === "rehearsal_expired") && <ModeLink href={path}>Back to photographer preview</ModeLink>}
    </p>
  );
}
