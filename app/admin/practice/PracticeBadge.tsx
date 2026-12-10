// The mark a practice invoice or contract carries everywhere in the admin.

import { T } from "../invoices/editorTheme";
import { PRACTICE_BADGE, PRACTICE_NOTICE } from "@/lib/practice/constants";
import { Notice } from "../invoices/ui";

export function PracticeBadge() {
  return (
    <span title={PRACTICE_NOTICE} className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.16em]"
      style={{ color: T.amber, border: `1px solid ${T.amber}`, fontFamily: T.mono }}>
      {PRACTICE_BADGE}
    </span>
  );
}

/** Says, at the top of a practice document, what it is and where it can go. */
export function PracticeNotice({ kind, inbox }: { kind: "invoice" | "contract"; inbox: string }) {
  return (
    <Notice tone="amber">
      <strong>Practice {kind}.</strong> Not a real booking, and no money is owed. It can only be emailed to your own inbox{inbox ? ` (${inbox})` : ""}.
      {kind === "invoice" ? " It shows placeholder payment details, and payments recorded on it never reach Revenue." : " It is left out of every count."}
    </Notice>
  );
}
