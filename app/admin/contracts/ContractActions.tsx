"use client";
// Everything that can be done to a contract, in one bar: save and send a
// draft; share, email, sign, replace or void one that is out. Anything that
// cannot be taken back asks first and says what it does.

import { ActionMenu } from "../ActionMenu";
import { useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { rehearsalQuery, type ContractEmailKind } from "@/lib/contracts/constants";
import { Button, Dialog, TextField } from "../invoices/ui";
import type { ContractDetailResponse } from "./contractsApi";
import { ConfirmDialog, linkButtonClass, linkButtonStyle } from "./ui";

export interface ContractActionHandlers {
  save: () => void;
  discard: () => void;
  refresh: () => void;
  issue: () => void;
  email: (kind: ContractEmailKind) => void;
  copyLink: () => void;
  countersign: () => void;
  replace: () => void;
  rotateLink: () => void;
  voidContract: (reason: string) => void;
  remove: () => void;
}

interface Props {
  detail: ContractDetailResponse;
  dirty: boolean;
  busy: boolean;
  /** Nothing blocks the draft and nothing is left to review. */
  ready: boolean;
  pdfUrl: string;
  on: ContractActionHandlers;
}

type Asking = "issue" | "refresh" | "replace" | "void" | null;
type BarProps = Props & { ask: (what: Asking) => void };

const MIN_REASON_CHARS = 3;
const REMINDERS_OFF = "Signature reminders are turned off in Contract settings.";

function VoidDialog({ number, onClose, onConfirm }: { number: number; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog title={`Void contract #${number}?`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm" style={{ color: T.inkSoft }}>The client&apos;s link will show the contract as void and it can no longer be signed. Its text, signatures and history are kept; this cannot be undone.</p>
        <TextField label="Reason" value={reason} onChange={setReason} placeholder="e.g. Client cancelled, sent in error" />
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Keep it</Button>
          <Button kind="danger" disabled={reason.trim().length < MIN_REASON_CHARS} onClick={() => onConfirm(reason.trim())}>Void contract</Button>
        </div>
      </div>
    </Dialog>
  );
}

function MoreMenu({ detail, dirty, busy, on, ask }: BarProps) {
  const { contract } = detail;
  const draft = contract.status === "draft";
  const item = "text-left";
  return (
    <ActionMenu className="sm:relative">
      <summary className={`${linkButtonClass} cursor-pointer list-none pointer-coarse:min-h-11 active:opacity-80`} style={linkButtonStyle}>More</summary>
      <div className="absolute left-0 z-20 sm:left-auto sm:right-0 mt-2 flex w-64 flex-col gap-1 rounded-xl p-2 pointer-coarse:[&>*]:min-h-11 [&>*]:active:opacity-80" style={{ background: T.panelSolid, border: `1px solid ${T.borderStrong}`, boxShadow: T.shadowHover }}>
        {draft && contract.inquiry_id !== null && <Button small kind="quiet" className={item} disabled={busy || dirty} onClick={() => ask("refresh")}>Refresh from booking</Button>}
        {!draft && !contract.superseded_by_id && <Button small kind="quiet" className={item} disabled={busy} onClick={() => ask("replace")}>Replace with a new version</Button>}
        {contract.status === "sent" && <Button small kind="quiet" className={item} disabled={busy} onClick={on.rotateLink}>Replace client link</Button>}
        {contract.inquiry_id !== null && <a href={`/admin/conversation/${contract.inquiry_id}`} className="rounded-full px-3 py-1 text-xs font-semibold" style={{ color: T.inkSoft }}>Open the booking</a>}
        {!draft && contract.status !== "void" && <Button small kind="quiet" className={item} style={{ color: T.red }} disabled={busy} onClick={() => ask("void")}>Void this contract</Button>}
        {(draft || contract.status === "void") && <Button small kind="quiet" className={item} style={{ color: T.red }} disabled={busy} onClick={on.remove}>{contract.status === "void" ? "Delete voided contract" : "Delete draft"}</Button>}
      </div>
    </ActionMenu>
  );
}

function DraftBar(props: BarProps) {
  const { detail, dirty, busy, ready, on, ask } = props;
  const sendable = !dirty && !busy && ready;
  const why = dirty ? "Save your changes first" : ready ? undefined : "Fix what is listed under “Not ready to send” first";
  return (
    <>
      {dirty && <Button kind="primary" disabled={busy} onClick={on.save}>{busy ? "Saving…" : "Save changes"}</Button>}
      {dirty && <Button kind="quiet" disabled={busy} onClick={on.discard}>Discard</Button>}
      <Button kind={dirty ? "ghost" : "primary"} disabled={!sendable} title={why} onClick={() => on.email("contract")}>Review &amp; send…</Button>
      <Button disabled={!sendable} title={why} onClick={() => ask("issue")}>Send without emailing</Button>
      {dirty
        ? <Button disabled title="Save your changes first">Preview as client</Button>
        : <a href={detail.linkPath} target="_blank" rel="noreferrer" className={linkButtonClass} style={linkButtonStyle}>Preview as client</a>}
      <MoreMenu {...props} />
    </>
  );
}

/** The emails that make sense for where an issued contract stands. */
function EmailButtons({ detail, busy, on }: Pick<Props, "detail" | "busy" | "on">) {
  const { status } = detail.summary;
  const awaitingClient = status === "sent" || status === "viewed";
  return (
    <>
      {awaitingClient && <Button disabled={busy} onClick={() => on.email("contract")}>Email contract…</Button>}
      {awaitingClient && <Button disabled={busy || !detail.remindersEnabled} title={detail.remindersEnabled ? undefined : REMINDERS_OFF} onClick={() => on.email("reminder")}>Send reminder…</Button>}
      {status === "partially_signed" && <Button disabled={busy} onClick={() => on.email("signed")}>Email signed confirmation…</Button>}
      {status === "signed" && <Button disabled={busy} onClick={() => on.email("completed")}>Email completed copy…</Button>}
    </>
  );
}

const PRACTICE_AS_CLIENT_HINT = "Opens this practice contract as its client, so you can sign directly while signed in here.";

/** Only a practice contract the client has not signed: the one place the photographer can stand in for the client. */
function PracticeAsClient({ detail }: Pick<Props, "detail">) {
  const { status } = detail.summary;
  if (!detail.contract.is_practice || (status !== "sent" && status !== "viewed")) return null;
  return <a href={`${detail.linkPath}${rehearsalQuery(true)}`} target="_blank" rel="noreferrer" title={PRACTICE_AS_CLIENT_HINT} className={linkButtonClass} style={linkButtonStyle}>Practice as client<span className="sr-only"> (opens in a new tab)</span></a>;
}

function IssuedBar(props: BarProps) {
  const { detail, busy, pdfUrl, on } = props;
  return (
    <>
      {detail.summary.needs_countersignature && <Button kind="primary" disabled={busy} onClick={on.countersign}>Sign as photographer…</Button>}
      <PracticeAsClient detail={detail} />
      <Button onClick={on.copyLink}>Copy client link</Button>
      <a href={pdfUrl} target="_blank" rel="noreferrer" className={linkButtonClass} style={linkButtonStyle}>Download PDF</a>
      <EmailButtons detail={detail} busy={busy} on={on} />
      <MoreMenu {...props} />
    </>
  );
}

function Confirmations({ asking, number, on, close }: { asking: Asking; number: number; on: ContractActionHandlers; close: () => void }) {
  const confirmed = (work: () => void) => () => { close(); work(); };
  if (asking === "issue") {
    return (
      <ConfirmDialog title={`Send contract #${number} without emailing?`} confirmLabel="Send without emailing" onClose={close} onConfirm={confirmed(on.issue)}>
        <p>This freezes the contract&apos;s text: it can no longer be edited, only replaced with a new version or voided.</p>
        <p>The client link starts working, so anyone you give it to can read the contract. Anyone with this private link can also sign it; no email code is required. No contract email is sent; you share the link yourself.</p>
      </ConfirmDialog>
    );
  }
  if (asking === "refresh") {
    return (
      <ConfirmDialog title="Refresh from booking?" confirmLabel="Refresh" onClose={close} onConfirm={confirmed(on.refresh)}>
        <p>The client, the session details, the fees and the items to review are read again from the booking and its invoice. Values you typed into those fields are replaced.</p>
        <p>The wording, the sign-by date and whether you also sign stay as they are.</p>
      </ConfirmDialog>
    );
  }
  if (asking === "replace") {
    return (
      <ConfirmDialog title={`Replace contract #${number} with a new version?`} confirmLabel="Start the new version" onClose={close} onConfirm={confirmed(on.replace)}>
        <p>A new draft is started with the same wording and details, for you to change.</p>
        <p>This contract stays exactly as it is. It is marked superseded only when the new version is sent, and the two stay linked.</p>
      </ConfirmDialog>
    );
  }
  if (asking === "void") return <VoidDialog number={number} onClose={close} onConfirm={(reason) => { close(); on.voidContract(reason); }} />;
  return null;
}

export function ContractActions(props: Props) {
  const [asking, setAsking] = useState<Asking>(null);
  const { detail, on } = props;
  const draft = detail.contract.status === "draft";
  const { status } = detail.summary;
  const remindersOff = !draft && !detail.remindersEnabled && (status === "sent" || status === "viewed");
  return (
    <div className="flex min-w-0 flex-col items-start gap-2 xl:items-end">
      <div className="relative flex flex-wrap items-center gap-2 xl:justify-end">
        {draft ? <DraftBar {...props} ask={setAsking} /> : <IssuedBar {...props} ask={setAsking} />}
      </div>
      {remindersOff && <p className="text-xs" style={{ color: T.inkFaint }}>{REMINDERS_OFF}</p>}
      <Confirmations asking={asking} number={detail.contract.contract_number} on={on} close={() => setAsking(null)} />
    </div>
  );
}
