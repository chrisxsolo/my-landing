// /contract/<token> — a client's contract, opened with the private link they
// were sent. The private link allows reading and deliberately signing it.
// Opening the page never signs anything. The signed-in photographer sees a
// preview; on a practice contract they can choose to practise as its client.

import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { resolveContractLink } from "@/lib/contracts/clientLink";
import { CLIENT_CONTRACT_PATH, CLIENT_REHEARSAL_PARAM, SIGNING_INTENT_TEXT, esignConsentText } from "@/lib/contracts/constants";
import { buildContractDocument } from "@/lib/contracts/document";
import { allowContractLinkRequest } from "@/lib/contracts/http";
import { loadBranding } from "@/lib/contracts/issue";
import { contractViewer } from "@/lib/contracts/publicRoute";
import { loadContractSettings } from "@/lib/contracts/settings";
import { clientCanSign } from "@/lib/contracts/status";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { ContractBeacon } from "../ContractBeacon";
import { ContractLinkExpired, ContractView } from "../ContractView";
import { PhotographerNote, type PhotographerMode } from "../PhotographerNote";
import { SigningPanel } from "../SigningPanel";
import { signingStepUrl, type SigningLink } from "../signingApi";
import { JourneyNavigation } from "@/app/booking/JourneyNavigation";
import { RecoverDocument } from "@/app/booking/RecoverDocument";
import { bookingPath } from "@/lib/bookingJourney/access";
import { invoiceForContractNavigation } from "@/lib/bookingJourney/navigation";
import { invoiceLinkPath } from "@/lib/invoices/clientLink";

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

type Query = Record<string, string | string[] | undefined>;

export default async function ContractPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Query> }) {
  const [{ token }, query, cookieStore, headerStore] = await Promise.all([params, searchParams, cookies(), headers()]);
  if (!allowContractLinkRequest(headerStore)) notFound();

  const db = createSupabaseServerClient();
  const path = `${CLIENT_CONTRACT_PATH}/${token}`;
  const link = await resolveContractLink(db, token, contractViewer(cookieStore, query[CLIENT_REHEARSAL_PARAM]));
  if (link.access === "denied") notFound();
  if (link.access === "expired") return <ContractLinkExpired photographerNote={link.rehearsal ? <PhotographerNote mode="rehearsal_expired" path={path} /> : null} recovery={!link.rehearsal && <RecoverDocument scope="contract" token={token} />} />;

  const today = todayInClientSessionTimeZone();
  const [settings, business] = await Promise.all([loadContractSettings(db), loadBranding(db)]);
  const doc = buildContractDocument(link.record, settings, business, today, link.preview);
  const signable = doc.sha256 !== null && clientCanSign(link.record.contract, today);
  const mode: PhotographerMode | null = link.rehearsal ? "rehearsal" : !link.preview ? null : doc.draft ? "draft" : link.canRehearse && signable ? "practice_preview" : "preview";
  const signing: SigningLink = { token, rehearsal: link.rehearsal };
  const invoice = await invoiceForContractNavigation(db, link.record.contract);
  return (
    <>
      <ContractView doc={doc} pdfHref={signingStepUrl(signing, "pdf")} photographerNote={mode && <PhotographerNote mode={mode} path={path} />}
        journey={<JourneyNavigation href={invoice ? bookingPath(invoice) : undefined}>
          {invoice && doc.status === "completed" && <a className="gp-btn" href={invoiceLinkPath(invoice)}>Continue to payment details</a>}
        </JourneyNavigation>}>
        {!link.preview && signable && doc.sha256 && (
          <SigningPanel link={signing} documentSha256={doc.sha256} clientName={doc.client.name}
            consentText={esignConsentText(business.name)} intentText={SIGNING_INTENT_TEXT} />
        )}
      </ContractView>
      {!link.preview && <ContractBeacon token={token} rehearsal={link.rehearsal} />}
    </>
  );
}
