"use client";
// One contract. A draft is a form beside a preview of its text; once sent it
// is read-only: the frozen text, where it stands, who has signed and its
// history, with what can be done about it across the top.

import { BookingLink } from "@/app/admin/booking-approvals/Queue";
import { useState } from "react";
import { T } from "@/app/admin/adminTheme";
import type { ContractEmailKind } from "@/lib/contracts/constants";
import { errorMessage } from "../invoices/invoicesApi";
import { Button, Notice, Panel, PanelTitle } from "../invoices/ui";
import { ContractActions, type ContractActionHandlers } from "./ContractActions";
import { ContractChecks } from "./ContractChecks";
import { ContractEmailDialog, type ContractEmailOutcome } from "./ContractEmailDialog";
import { BookingFields, PartiesFields, WordingEditor } from "./ContractFieldsForm";
import { ContractHistory } from "./ContractHistory";
import { ContractPreview } from "./ContractPreview";
import { ContractSignatures, ContractStanding } from "./ContractSignatures";
import { contractsApi, type ContractDetailResponse } from "./contractsApi";
import { CountersignDialog } from "./CountersignDialog";
import type { ContractForm } from "./editorState";
import { ContractStatusChip } from "./ui";
import { useContractEditor, type ContractEditorState } from "./useContractEditor";
import { PracticeBadge, PracticeNotice } from "../practice/PracticeBadge";

interface Props {
  id: string;
  showToast: (msg: string, ok?: boolean) => void;
  onBack: () => void;
  onChanged: () => void;
  onOpenSettings: () => void;
  /** Opens another contract: the one this replaces, or the one that replaced it. */
  onOpen: (id: string) => void;
}

interface Openers { email: (kind: ContractEmailKind) => void; countersign: () => void }

const LEAVE_QUESTION = "Leave without saving your changes?";

function useHandlers(editor: ContractEditorState, props: Props, open: Openers): ContractActionHandlers {
  const { id, showToast, onBack, onChanged, onOpen } = props;
  const linkPath = editor.detail?.linkPath ?? null;
  const failed = (failure: unknown) => showToast(errorMessage(failure), false);
  return {
    save: () => void editor.save(),
    discard: editor.discard,
    refresh: () => void editor.act(() => contractsApi.refreshFromBooking(id), "Refreshed from the booking ✓"),
    issue: () => void editor.act(() => contractsApi.issue(id), "Contract sent without an email. The client link now works."),
    email: open.email,
    countersign: open.countersign,
    copyLink: () => {
      if (!linkPath) return;
      navigator.clipboard.writeText(`${window.location.origin}${linkPath}`).then(() => showToast("Client link copied ✓"), () => showToast("Could not copy the link", false));
    },
    replace: () => {
      contractsApi.replace(id).then(({ replacementId }) => { showToast("New version started as a draft"); onChanged(); onOpen(replacementId); }, failed);
    },
    rotateLink: () => {
      if (window.confirm("Replace the client link? The link already sent to the client will stop working.")) void editor.act(() => contractsApi.rotateLink(id), "Client link replaced. Send the client the new one.");
    },
    voidContract: (reason) => void editor.act(() => contractsApi.voidContract(id, reason), "Contract voided"),
    remove: () => {
      if (!window.confirm(editor.detail?.contract.status === "void" ? "Delete this voided contract from your workspace? Its history is retained for your records." : "Delete this draft? This cannot be undone.")) return;
      contractsApi.remove(id).then(() => { showToast("Contract deleted"); onChanged(); onBack(); }, failed);
    },
  };
}

function RelatedNotices({ detail, onOpen }: { detail: ContractDetailResponse; onOpen: (id: string) => void }) {
  const { contract, summary } = detail;
  const { supersedes_id: earlier, superseded_by_id: newer } = contract;
  return (
    <>
      {contract.status === "void" && <Notice tone="red">This contract is void{contract.void_reason ? `: ${contract.void_reason}` : ""}. It is kept for the record and cannot be changed or signed.</Notice>}
      {summary.status === "expired" && <Notice tone="amber">The sign-by date has passed, so the client can no longer sign this contract. To send it again, replace it with a new version.</Notice>}
      {newer && <Notice tone="amber">This contract was replaced by a newer version. <Button small className="ml-2" onClick={() => onOpen(newer)}>Open the newer contract</Button></Notice>}
      {earlier && (
        <Notice tone="blue">
          {contract.status === "draft"
            ? "This draft will replace an earlier contract. The earlier one stays exactly as it is, and is marked superseded only when this draft is sent."
            : "This contract replaced an earlier one."}
          <Button small className="ml-2" onClick={() => onOpen(earlier)}>Open the earlier contract</Button>
        </Notice>
      )}
    </>
  );
}

function DraftForm({ editor, detail, form, onOpenSettings }: { editor: ContractEditorState; detail: ContractDetailResponse; form: ContractForm; onOpenSettings: () => void }) {
  return (
    <fieldset disabled={editor.busy} className="min-w-0 space-y-5">
      <ContractChecks blockers={detail.blockers} warnings={detail.warnings} reviewReasons={form.review_reasons} dirty={editor.dirty}
        onResolve={(reason) => editor.setFields({ review_reasons: form.review_reasons.filter((entry) => entry !== reason) })} onOpenSettings={onOpenSettings} />
      <Panel>
        <PanelTitle kicker="Who signs, and by when" title="Client and signing" />
        <PartiesFields form={form} set={editor.setFields} photographerName={detail.photographerName} invoice={detail.invoice} onOpenSettings={onOpenSettings} locked={detail.contract.is_practice === true} />
      </Panel>
      <Panel>
        <PanelTitle kicker="Filled into the wording" title="Fields" />
        <BookingFields form={form} fields={detail.fields} setVariable={editor.setVariable} />
      </Panel>
      <Panel><WordingEditor form={form} set={editor.setFields} /></Panel>
    </fieldset>
  );
}

function TextPanel({ detail, dirty }: { detail: ContractDetailResponse; dirty: boolean }) {
  const draft = detail.contract.status === "draft";
  return (
    <Panel>
      <PanelTitle kicker={draft ? "As last saved" : "Frozen when it was sent"} title={draft ? "Preview" : "Contract text"} />
      {draft && dirty && <div className="mb-4"><Notice tone="amber">Save to see your changes here.</Notice></div>}
      <ContractPreview text={detail.text} />
    </Panel>
  );
}

function Header({ detail, dirty, onBack, children }: { detail: ContractDetailResponse; dirty: boolean; onBack: () => void; children: React.ReactNode }) {
  const { contract, summary } = detail;
  const subtitle = [contract.client_name || "No client yet", contract.service_label, contract.inquiry_id !== null && `Booking #${contract.inquiry_id}`, detail.invoice && `Invoice #${detail.invoice.invoice_number}`];
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <button type="button" onClick={onBack} className="mb-1 inline-flex min-h-8 items-center text-xs font-semibold" style={{ color: T.inkSoft }}>← Contracts</button>
        <h1 className="flex flex-wrap items-center gap-3 text-3xl" style={{ color: T.ink, fontFamily: T.display }}>
          Contract #{contract.contract_number} <ContractStatusChip status={summary.status} />{contract.is_practice && <PracticeBadge />}
        </h1>
        <p className="text-sm" style={{ color: T.inkSoft }}>{subtitle.filter(Boolean).join(" · ")}{dirty ? " · unsaved changes" : ""}</p>
      </div>
      <BookingLink id={contract.id} />
      {children}
    </div>
  );
}

function sentToast(to: string, outcome: ContractEmailOutcome): string {
  return outcome === "sent" ? `Email sent to ${to} ✓` : `That email had already gone to ${to}. It was not sent again.`;
}

export function ContractEditor(props: Props) {
  const { id, showToast, onBack, onChanged, onOpenSettings, onOpen } = props;
  const editor = useContractEditor(id, showToast, onChanged);
  const [emailKind, setEmailKind] = useState<ContractEmailKind | null>(null);
  const [signing, setSigning] = useState(false);
  const handlers = useHandlers(editor, props, { email: setEmailKind, countersign: () => setSigning(true) });
  const { detail, form } = editor;
  if (!detail || !form) return <p className="py-10 text-center text-sm" style={{ color: T.inkSoft }}>Loading contract…</p>;

  const { contract } = detail;
  const draft = contract.status === "draft";
  const ready = detail.blockers.length === 0 && form.review_reasons.length === 0;
  const leave = (go: () => void) => () => { if (!editor.dirty || window.confirm(LEAVE_QUESTION)) go(); };
  const openSettings = leave(onOpenSettings);
  const afterEmail = () => { setEmailKind(null); onChanged(); void editor.reload(); };
  return (
    <div className="space-y-5">
      <Header detail={detail} dirty={editor.dirty} onBack={leave(onBack)}>
        <ContractActions detail={detail} dirty={editor.dirty} busy={editor.busy} ready={ready} pdfUrl={contractsApi.pdfUrl(id)} on={handlers} />
      </Header>
      {editor.conflict && (
        <Notice tone="red">
          This contract was changed somewhere else, so nothing was saved. Reloading shows the contract as it is now and drops anything typed here.
          <Button small className="ml-2" onClick={() => void editor.reload()}>Reload contract</Button>
        </Notice>
      )}
      {contract.is_practice && <PracticeNotice kind="contract" inbox={contract.client_email} />}
      <RelatedNotices detail={detail} onOpen={(other) => leave(() => onOpen(other))()} />
      <nav aria-label="Contract sections" className="flex flex-wrap gap-x-5 border-y py-2 text-sm xl:hidden" style={{ borderColor: T.rowBorder, color: T.inkSoft }}>
        <a href="#contract-document" className="py-1 underline">{draft ? "Edit details" : "Contract text"}</a>
        <a href="#contract-standing" className="py-1 underline">{draft ? "Preview" : "Signatures"}</a>
        <a href="#contract-history" className="py-1 underline">History</a>
      </nav>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div id="contract-document" className="min-w-0 scroll-mt-20" tabIndex={-1}>{draft ? <DraftForm editor={editor} detail={detail} form={form} onOpenSettings={openSettings} /> : <TextPanel detail={detail} dirty={false} />}</div>
        <div className="min-w-0 space-y-5">
          <div id="contract-standing" className="scroll-mt-20 space-y-5" tabIndex={-1}>{draft ? <TextPanel detail={detail} dirty={editor.dirty} /> : <><ContractStanding detail={detail} /><ContractSignatures detail={detail} /></>}</div>
          <div id="contract-history" className="scroll-mt-20" tabIndex={-1}><ContractHistory events={detail.events} emails={detail.emails} /></div>
        </div>
      </div>
      {emailKind && (
        <ContractEmailDialog contractId={id} kind={emailKind} issues={draft} onClose={afterEmail}
          onSent={(to, outcome) => { showToast(sentToast(to, outcome)); afterEmail(); }} />
      )}
      {signing && contract.document_sha256 && (
        <CountersignDialog contractId={id} contractNumber={contract.contract_number} documentSha256={contract.document_sha256} photographerName={detail.photographerName}
          onClose={() => setSigning(false)}
          onSigned={(completed) => { setSigning(false); showToast(completed ? "Contract signed ✓ Every signature is in." : "Signature recorded ✓"); onChanged(); void editor.reload(); }} />
      )}
    </div>
  );
}
