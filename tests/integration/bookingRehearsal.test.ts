// A synthetic standard booking in the reset-only test database. Live practice
// records intentionally cannot join a real booking, ledger or portal.
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeAll, expect, it, vi } from "vitest";
import { restoreBooking } from "./restoreRehearsal";
import { service } from "./helpers";
import { file, issued, load, payment, prepareReportTests } from "./invoiceReportSupport";
import { context, EVIDENCE, issued as contract, signature, STUDIO, VARIABLES } from "./contractFixtures";
import { POST as contact } from "@/app/api/contact/route";
import { signViaPrivateLink } from "@/lib/contracts/signing";
import { saveContractSettings } from "@/lib/contracts/settings";
import { recordInvoicePayment } from "@/lib/invoices/payments";
import { verifyPaymentReport } from "@/lib/invoices/paymentReports";
import { loadPortalDocuments } from "@/lib/portalDocuments/load";
import type { ClientSessionRow } from "@/lib/clientSessions";

const email = "synthetic@example.com";
const name = "Synthetic Client";
beforeAll(async () => {
  await prepareReportTests();
  vi.stubEnv("CLIENT_LINK_SECRET", randomUUID());
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", process.env.SUPABASE_TEST_URL);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_TEST_SERVICE_KEY);
  vi.stubEnv("RESEND_API_KEY", "");
  await saveContractSettings(service, STUDIO);
});

async function inquire() {
  const anonymousSessionId = randomUUID();
  const submit = () => contact(new NextRequest("http://localhost/api/contact", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, email, anonymousSessionId, sessionType: "Couples",
      date: "2027-06-12", message: "Synthetic engagement session request.",
      location: "Pier 7, San Francisco", renderedAt: Date.now() - 5000, website: "" }),
  }));
  expect((await submit()).status).toBe(200);
  expect((await submit()).status).toBe(429);
  const row = await service.from("inquiries").select("id,anonymous_session_id").eq("email", email).single().throwOnError();
  expect(row.data.anonymous_session_id).toBe(anonymousSessionId);
  return Number(row.data.id);
}

async function sign(inquiry_id: number, invoice_id: string) {
  const draft = await contract({ inquiry_id, invoice_id, client_email: email, client_name: name,
    service_key: "engagement", service_label: "Engagement photography", session_date: "2027-06-12",
    variables: { ...VARIABLES, SESSION_DATE: "June 12, 2027", FINAL_DATE: "June 12, 2027",
      SESSION_LOCATION: "Pier 7, San Francisco", SESSION_TYPE: "Engagement",
      TOTAL_FEE: "$500.00", RETAINER: "$250.00", REMAINING: "$250.00" } });
  const proof = signature(draft, "unused", { signer_name: name, signature_text: name });
  expect((await signViaPrivateLink(context, draft, proof, EVIDENCE)).completed).toBe(true);
  return draft.contract.id;
}

it("rehearses contact through signed terms, reviewed retainer, portal and gallery expiration", async () => {
  const inquiry_id = await inquire();
  const record = await issued(inquiry_id);
  const invoice_id = record.invoice.id;
  const contract_id = await sign(inquiry_id, invoice_id);
  const { report } = await file(record);
  expect((await load(invoice_id)).payments).toHaveLength(0);
  const review = payment(randomUUID());
  const receipt = await recordInvoicePayment(service, record, review);
  if (receipt.outcome !== "recorded") throw Error("Expected a recorded payment");
  expect(receipt.bookingUpdated).toBe(true);
  await verifyPaymentReport(service, invoice_id, report.id, receipt.paymentId);
  expect((await recordInvoicePayment(service, record, review)).outcome).toBe("already_recorded");
  expect((await load(invoice_id)).payments).toHaveLength(1);
  const { data } = await service.from("client_sessions").update({ portal_autofill: true })
    .eq("client_email", email).select("*").single<ClientSessionRow>().throwOnError();
  const slug = "rehearsal-" + randomUUID();
  const now = Date.now();
  const gallery = { slug, title: "Synthetic rehearsal", client_session_id: data.id, client_email: email,
    inquiry_id, invoice_id, contract_id, status: "published", expires_at: new Date(now + 60_000).toISOString() };
  await service.from("client_galleries").insert(gallery).throwOnError();
  const portal = async (at: number) => (await loadPortalDocuments(service, [data], new Date(at))).get(data.id);
  const tiles = await portal(now);
  expect(tiles?.invoice?.href).toBeTruthy();
  expect(tiles?.contract?.href).toBeTruthy();
  expect(tiles?.contract?.nextStep).toBeNull();
  expect(tiles?.galleryHref).toBe("/gallery/" + slug);
  expect((await portal(now + 61_000))?.galleryHref).toBeNull();
  restoreBooking(invoice_id, contract_id);
});
