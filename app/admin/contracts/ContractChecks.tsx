"use client";
// What stands between a draft contract and a client: blockers that must be
// fixed, review items a person must settle, and things worth a glance. The
// blockers and warnings are the server's, as of the last save.

import { T } from "@/app/admin/adminTheme";
import { REVIEW_BLOCKER } from "@/lib/contracts/checks";
import { Button, Panel, PanelTitle } from "../invoices/ui";

const SETTINGS_MENTION = /Contract settings/;

interface Props {
  blockers: string[];
  warnings: string[];
  /** The review items still on the form; settling one takes effect on the next save. */
  reviewReasons: string[];
  /** Unsaved changes: the blockers and warnings describe the contract as last saved. */
  dirty: boolean;
  onResolve: (reason: string) => void;
  onOpenSettings: () => void;
}

function Line({ mark, color, children }: { mark: string; color: string; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm" style={{ color: T.ink }}>
      <span aria-hidden className="mt-0.5 font-bold" style={{ color }}>{mark}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </li>
  );
}

export function ContractChecks({ blockers: allBlockers, warnings, reviewReasons, dirty, onResolve, onOpenSettings }: Props) {
  // The review items are listed one by one below, so the line that stands for all of them is left out.
  const blockers = allBlockers.filter((blocker) => blocker !== REVIEW_BLOCKER);
  const clear = !allBlockers.length && !reviewReasons.length;
  return (
    <Panel tone={clear ? (warnings.length ? "amber" : "green") : "red"}>
      <PanelTitle kicker="Before it goes out" title={clear ? "Ready to send" : "Not ready to send"} />
      <ul className="space-y-2">
        {blockers.map((blocker) => (
          <Line key={blocker} mark="✕" color={T.red}>
            {blocker}
            {SETTINGS_MENTION.test(blocker) && <> <button type="button" className="underline" style={{ color: T.amber }} onClick={onOpenSettings}>Open Contract settings</button></>}
          </Line>
        ))}
        {reviewReasons.map((reason) => (
          <Line key={reason} mark="?" color={T.amber}>
            {reason}
            <span className="mt-1 block"><Button small onClick={() => onResolve(reason)}>Mark as checked</Button></span>
          </Line>
        ))}
        {warnings.map((warning) => <Line key={warning} mark="!" color={T.amber}>{warning}</Line>)}
        {clear && !warnings.length && <Line mark="✓" color={T.green}>Client, fields and wording all check out.</Line>}
      </ul>
      {dirty && <p className="mt-3 text-xs" style={{ color: T.inkFaint }}>This list describes the contract as last saved. Save to check your changes.</p>}
    </Panel>
  );
}
