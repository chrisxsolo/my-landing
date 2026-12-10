"use client";
// Where an issued contract stands and who has signed it: the times it was
// sent, opened and signed, the fingerprint of its frozen text, and each
// signature with the evidence recorded beside it. Read-only.

import { T } from "@/app/admin/adminTheme";
import type { SignerRole } from "@/lib/contracts/constants";
import type { ContractRow, ContractSignatureRow } from "@/lib/contracts/types";
import { formatLongDate } from "@/lib/invoices/document";
import { Panel, PanelTitle } from "../invoices/ui";
import type { ContractDetailResponse } from "./contractsApi";
import { ContractStatusChip, dateTime } from "./ui";

const ROLE_LABELS: Record<SignerRole, string> = { client: "Client", photographer: "Photographer" };

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 py-1.5 text-sm" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
      <dt style={{ color: T.inkSoft }}>{label}</dt>
      <dd className="text-right" style={{ color: T.ink }}>{children}</dd>
    </div>
  );
}

function viewed(contract: ContractRow): string {
  if (!contract.first_viewed_at) return "Not opened yet";
  const times = contract.view_count === 1 ? "once" : `${contract.view_count} times`;
  return `${dateTime(contract.first_viewed_at)} · opened ${times}`;
}

export function ContractStanding({ detail }: { detail: ContractDetailResponse }) {
  const { contract, summary } = detail;
  return (
    <Panel>
      <PanelTitle kicker="Where it stands" title="Status" right={<ContractStatusChip status={summary.status} />} />
      <dl>
        <Fact label="Sent">{dateTime(contract.sent_at)}</Fact>
        <Fact label="First opened by the client">{viewed(contract)}</Fact>
        <Fact label="Client signed">{contract.client_signed_at ? dateTime(contract.client_signed_at) : "Not yet"}</Fact>
        {contract.countersign_required && <Fact label="Photographer signed">{contract.photographer_signed_at ? dateTime(contract.photographer_signed_at) : "Not yet"}</Fact>}
        {contract.completed_at && <Fact label="Completed">{dateTime(contract.completed_at)}</Fact>}
        {contract.declined_at && <Fact label="Declined">{dateTime(contract.declined_at)}{contract.decline_reason ? ` · “${contract.decline_reason}”` : ""}</Fact>}
        {contract.voided_at && <Fact label="Voided">{dateTime(contract.voided_at)}</Fact>}
        {contract.sign_by && <Fact label="Sign by">{formatLongDate(contract.sign_by)}</Fact>}
      </dl>
      <p className="mt-4 text-[10px] font-black uppercase tracking-[0.14em]" style={{ color: T.inkFaint }}>SHA-256 fingerprint of the text</p>
      <p className="mt-1 break-all text-xs" style={{ color: T.inkSoft, fontFamily: T.mono }}>{contract.document_sha256 ?? "None recorded"}</p>
      <p className="mt-1 text-xs" style={{ color: T.inkFaint }}>Worked out from the exact text shown below when the contract was sent. Each signature records the fingerprint it was made against.</p>
    </Panel>
  );
}

function Mark({ signature }: { signature: ContractSignatureRow }) {
  if (signature.method === "drawn") return <span style={{ color: T.inkSoft }}>Drawn by hand</span>;
  return <span className="text-lg italic" style={{ color: T.ink, fontFamily: T.display }}>{signature.signature_text}</span>;
}

function SignatureCard({ signature }: { signature: ContractSignatureRow }) {
  return (
    <li className="py-3" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
      <p className="text-[10px] font-black uppercase tracking-[0.14em]" style={{ color: T.amber }}>{ROLE_LABELS[signature.role]}</p>
      <p className="text-sm font-semibold" style={{ color: T.ink }}>{signature.signer_name}</p>
      <p className="break-all text-xs" style={{ color: T.inkSoft }}>{signature.signer_email}</p>
      <p className="mt-2"><Mark signature={signature} /></p>
      <p className="mt-2 text-xs" style={{ color: T.inkSoft }}>
        Signed {dateTime(signature.signed_at)} · IP address <span style={{ fontFamily: T.mono }}>{signature.ip_address || "not recorded"}</span>
      </p>
    </li>
  );
}

function Waiting({ role }: { role: SignerRole }) {
  return (
    <li className="py-3 text-sm" style={{ borderTop: `1px solid ${T.rowBorder}`, color: T.inkSoft }}>
      <span className="text-[10px] font-black uppercase tracking-[0.14em]" style={{ color: T.inkFaint }}>{ROLE_LABELS[role]}</span>
      <span className="block">Not signed yet</span>
    </li>
  );
}

export function ContractSignatures({ detail }: { detail: ContractDetailResponse }) {
  const { contract, signatures } = detail;
  const signed = (role: SignerRole) => signatures.some((signature) => signature.role === role);
  return (
    <Panel>
      <PanelTitle kicker="Who has signed" title="Signatures" />
      <ul>
        {signatures.map((signature) => <SignatureCard key={signature.id} signature={signature} />)}
        {!signed("client") && <Waiting role="client" />}
        {contract.countersign_required && !signed("photographer") && <Waiting role="photographer" />}
      </ul>
      <p className="mt-3 text-xs" style={{ color: T.inkFaint }}>A drawn signature is shown in the PDF and on the client&apos;s page.</p>
    </Panel>
  );
}
