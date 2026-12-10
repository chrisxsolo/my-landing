// /contract/<token> — a client's contract, opened with the private link they
// were sent. No account: the signed link opens it to read, and signing it
// additionally needs a code sent to the email address it was made out to.
// Opening the page never signs anything.

import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { resolveContractLink } from "@/lib/contracts/clientLink";
import { SIGNING_INTENT_TEXT, esignConsentText } from "@/lib/contracts/constants";
import { buildContractDocument } from "@/lib/contracts/document";
import { allowContractLinkRequest } from "@/lib/contracts/http";
import { loadBranding } from "@/lib/contracts/issue";
import { loadContractSettings } from "@/lib/contracts/settings";
import { clientCanSign } from "@/lib/contracts/status";
import { maskEmail } from "@/lib/contracts/verification";
import { isPhotographer } from "@/lib/invoices/publicAccess";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { ContractBeacon } from "../ContractBeacon";
import { ContractLinkExpired, ContractView } from "../ContractView";
import { SigningPanel } from "../SigningPanel";

export const dynamic = "force-dynamic";

// The title never names the client or the contract: it ends up in browser
// history and link previews.
export const metadata: Metadata = {
  title: "Your photography agreement",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false, noimageindex: true } },
  referrer: "no-referrer",
  openGraph: null,
  twitter: null,
};

const PREVIEW_NOTES = {
  draft: "Draft preview. Only you can open this; the client's link starts working when the contract is sent.",
  issued: "You are signed in as the photographer. This is what the client sees, without the signing steps; your visit is not counted as theirs.",
} as const;

export default async function ContractPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  if (!allowContractLinkRequest(headerStore)) notFound();

  const db = createSupabaseServerClient();
  const link = await resolveContractLink(db, token, isPhotographer(cookieStore));
  if (link.access === "denied") notFound();
  if (link.access === "expired") return <ContractLinkExpired />;

  const today = todayInClientSessionTimeZone();
  const [settings, business] = await Promise.all([loadContractSettings(db), loadBranding(db)]);
  const doc = buildContractDocument(link.record, settings, business, today, link.preview);
  const previewNote = !link.preview ? null : doc.draft ? PREVIEW_NOTES.draft : PREVIEW_NOTES.issued;
  const canSign = !link.preview && doc.sha256 !== null && clientCanSign(link.record.contract, today);
  return (
    <>
      <ContractView doc={doc} pdfHref={`/api/contract/${token}/pdf`} previewNote={previewNote}>
        {canSign && doc.sha256 && (
          <SigningPanel token={token} documentSha256={doc.sha256} clientName={doc.client.name} emailHint={maskEmail(doc.client.email)}
            consentText={esignConsentText(business.name)} intentText={SIGNING_INTENT_TEXT} />
        )}
      </ContractView>
      {!link.preview && <ContractBeacon token={token} />}
    </>
  );
}
