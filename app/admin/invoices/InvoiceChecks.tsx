"use client";
// What stands between this invoice and a client: blockers that must be
// fixed, review items a person must settle, and things worth a glance.

import { T } from "@/app/admin/adminTheme";
import type { InvoiceCheck } from "@/lib/invoices/validate";
import { Button, Panel, PanelTitle } from "./ui";

const REVIEW_PREFIX = "Needs review: ";

interface Props {
  check: InvoiceCheck;
  settingsProblems: string[];
  resolverWarnings: string[];
  /** Already with the client: the checks now guard what a saved change would show them. */
  issued: boolean;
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

const TITLES = {
  draft: { kicker: "Before it goes out", clear: "Ready to send", blocked: "Not ready to send" },
  issued: { kicker: "With the client", clear: "Everything checks out", blocked: "Needs fixing" },
} as const;

export function InvoiceChecks({ check, settingsProblems, resolverWarnings, issued, onResolve, onOpenSettings }: Props) {
  const review = check.blockers.filter((blocker) => blocker.startsWith(REVIEW_PREFIX)).map((blocker) => blocker.slice(REVIEW_PREFIX.length));
  const blockers = check.blockers.filter((blocker) => !blocker.startsWith(REVIEW_PREFIX));
  const warnings = [...check.warnings, ...resolverWarnings];
  const clear = !blockers.length && !review.length && !settingsProblems.length;
  const titles = TITLES[issued ? "issued" : "draft"];
  return (
    <Panel tone={clear ? (warnings.length ? "amber" : "green") : "red"}>
      <PanelTitle kicker={titles.kicker} title={clear ? titles.clear : titles.blocked} />
      <ul className="space-y-2">
        {blockers.map((blocker) => <Line key={blocker} mark="✕" color={T.red}>{blocker}</Line>)}
        {settingsProblems.map((problem) => (
          <Line key={problem} mark="✕" color={T.red}>{problem} <button type="button" className="underline" style={{ color: T.amber }} onClick={onOpenSettings}>Open Payment settings</button></Line>
        ))}
        {review.map((reason) => (
          <Line key={reason} mark="?" color={T.amber}>
            {reason}
            <span className="mt-1 block"><Button small onClick={() => onResolve(reason)}>I checked this</Button></span>
          </Line>
        ))}
        {warnings.map((warning) => <Line key={warning} mark="!" color={T.amber}>{warning}</Line>)}
        {clear && !warnings.length && <Line mark="✓" color={T.green}>Client, items, prices, location and schedule all check out.</Line>}
      </ul>
    </Panel>
  );
}
