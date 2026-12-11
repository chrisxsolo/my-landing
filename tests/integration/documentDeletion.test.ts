import { beforeAll, expect, it } from "vitest";
import { anon, service } from "./helpers";
import { fields, issued, clientSigns, load } from "./contractFixtures";
import { deleteContractDocument, listContractRecords, loadContractRecord, saveContract, voidContract } from "@/lib/contracts/store";
import { deleteInvoiceDocument, listInvoiceRecords, loadInvoiceRecord, saveInvoice, voidInvoice } from "@/lib/invoices/store";
import { blankInvoice } from "@/lib/invoices/fromDraft";

beforeAll(() => { process.env.CLIENT_LINK_SECRET = "integration-test-secret"; });
it("removes a voided invoice from lists and links while retaining its history", async () => {
  const saved = await saveInvoice(service, null, 0, blankInvoice("2026-12-10"));
  await voidInvoice(service, saved.id, "Synthetic cleanup test");
  await deleteInvoiceDocument(service, saved.id);
  expect(await loadInvoiceRecord(service, saved.id)).toBeNull();
  expect((await listInvoiceRecords(service)).some(row => row.invoice.id === saved.id)).toBe(false);
  const retained = await service.from("invoices").select("status,deleted_at").eq("id", saved.id).single();
  expect(retained.data).toMatchObject({ status: "void", deleted_at: expect.any(String) });
  expect((await service.from("invoice_events").select("id").eq("invoice_id", saved.id)).data?.length).toBeGreaterThan(0);
});
it("removes a signed voided contract without destroying its signature", async () => {
  const record = await issued({ countersign_required: false });
  await clientSigns(record);
  const signed = await load(record.contract.id);
  await voidContract(service, record.contract.id, "Synthetic cleanup test");
  await deleteContractDocument(service, record.contract.id);
  expect(await loadContractRecord(service, record.contract.id)).toBeNull();
  expect((await listContractRecords(service)).some(row => row.contract.id === record.contract.id)).toBe(false);
  const retained = await service.from("contracts").select("document_sha256,deleted_at").eq("id", record.contract.id).single();
  expect(retained.data).toMatchObject({ document_sha256: signed.contract.document_sha256, deleted_at: expect.any(String) });
  expect((await service.from("contract_signatures").select("id").eq("contract_id", record.contract.id)).data).toHaveLength(1);
});
it("refuses deleting an issued contract and still deletes unsent drafts", async () => {
  const record = await issued();
  await expect(deleteContractDocument(service, record.contract.id)).rejects.toMatchObject({ status: 409 });
  const draft = await saveContract(service, null, 0, fields());
  await deleteContractDocument(service, draft.id);
  expect(await loadContractRecord(service, draft.id)).toBeNull();
});
it("does not expose deletion functions to anonymous callers", async () => {
  const result = await anon.rpc("delete_invoice_document", { p_id: "11111111-1111-4111-8111-111111111111" });
  expect(result.error).not.toBeNull();
});
it("closes pending payment alerts when a voided invoice is removed", async () => {
  const saved = await saveInvoice(service, null, 0, blankInvoice("2026-12-10"));
  const { data: report, error } = await service.from("invoice_payment_reports").insert({ invoice_id: saved.id, idempotency_key: crypto.randomUUID(), method: "zelle", amount_cents: 1000 }).select("id").single();
  if (error) throw error;
  await voidInvoice(service, saved.id, "Synthetic cleanup test");
  await deleteInvoiceDocument(service, saved.id);
  const result = await service.from("invoice_payment_reports").select("status,review_note").eq("id", report.id).single();
  expect(result.data).toEqual({ status: "dismissed", review_note: "Voided invoice deleted from workspace." });
});
it("excludes removed practice documents from the practice client", async () => {
  const { startPracticeInvoice, listPracticeDocuments } = await import("@/lib/practice/documents");
  const invoice = await startPracticeInvoice(service, "2026-12-10", "synthetic@example.com", true);
  await voidInvoice(service, invoice.id, "Synthetic cleanup test");
  await deleteInvoiceDocument(service, invoice.id);
  expect((await listPracticeDocuments(service)).invoices.some(row => row.id === invoice.id)).toBe(false);
});
it("invalidates a claimed notice when its voided invoice is removed", async () => {
  const saved = await saveInvoice(service, null, 0, blankInvoice("2026-12-10"));
  const { data: report, error } = await service.from("invoice_payment_reports").insert({ invoice_id: saved.id, idempotency_key: crypto.randomUUID(), method: "zelle", amount_cents: 1000 }).select("id").single();
  if (error) throw error;
  const claim = await service.rpc("claim_invoice_payment_report_notifications", { p_report_id: report.id });
  expect(claim.error).toBeNull();
  expect(claim.data).toHaveLength(1);
  await voidInvoice(service, saved.id, "Synthetic cleanup test");
  await deleteInvoiceDocument(service, saved.id);
  const result = await service.from("invoice_payment_reports").select("notification_status,notification_lease_until").eq("id", report.id).single();
  expect(result.data).toEqual({ notification_status: "exhausted", notification_lease_until: null });
});
