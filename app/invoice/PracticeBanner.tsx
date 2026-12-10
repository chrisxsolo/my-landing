// The strip across a practice invoice or contract. It prints with the page,
// so a saved or printed copy still says what it is.

import { G } from "@/lib/portalTheme";
import { PRACTICE_NOTICE } from "@/lib/practice/constants";

export function PracticeBanner() {
  return (
    <p role="note" className="px-4 py-2 text-center text-xs font-semibold" style={{ background: G.accentBg, color: G.ink, borderBottom: `1px solid ${G.accentBorder}` }}>
      {PRACTICE_NOTICE}
    </p>
  );
}
