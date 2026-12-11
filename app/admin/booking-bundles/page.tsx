"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { checkAuth } from "@/lib/adminAuth";
import { C } from "@/lib/colors";
import type { BundleInput, BundleRow, BundleReview as Review, BookingPreparation } from "@/lib/bookingBundles/schema";
import type { BundlePackage } from "@/lib/bookingBundles/catalog";
import type { GalleryPreset } from "@/lib/galleries/presetCatalog";
import { useInvoiceToast } from "../invoices/useInvoiceToast";
import { BundleFields, inputClass, inputStyle } from "./BundleFields";
import { BundleReview } from "./BundleReview";

type Preparation = BookingPreparation & { id: string; invoice_id: string; contract_id: string; gallery_id: string; client_name: string; client_email: string; prep_subject: string };
interface Options { bundles: BundleRow[]; packages: BundlePackage[]; templates: { id: string; name: string }[]; galleries: GalleryPreset[]; inquiries: { id: number; name: string; email: string; session_date: string | null }[]; preparations: Preparation[]; sessions: { id: string; client_name: string; client_email: string; session_date: string | null; session_type: string | null }[] }
const ignoreParentToast = () => undefined;
async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/admin/booking-bundles${path}`, { cache: "no-store", ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "The request failed.");
  return data;
}
function blank(options: Options): BundleInput {
  return { name: "New booking bundle", package_key: options.packages[0]?.key ?? "", template_id: options.templates[0]?.id ?? "", retainer_percent: 50, retainer_due_days: 7, balance_days_before: 0,
    prep_subject: "Getting ready for your photography session", prep_message: "Please arrive ready for your session. Bring your planned outfits and any personal items you would like photographed. Reply if you have any questions.",
    questions: [{ id: "q1", label: "What would you most like us to capture?", required: false }], gallery_settings: options.galleries[0].settings };
}
function asInput(row: BundleRow): BundleInput {
  return { name: row.name, package_key: row.package_key, template_id: row.template_id, retainer_percent: row.retainer_percent, retainer_due_days: row.retainer_due_days, balance_days_before: row.balance_days_before,
    prep_subject: row.prep_subject, prep_message: row.prep_message, questions: row.questions, gallery_settings: row.gallery_settings };
}
export default function BookingBundlesPage() {
  const router = useRouter();
  const { showToast, notice } = useInvoiceToast(ignoreParentToast);
  const [options, setOptions] = useState<Options | null>(null);
  const [value, setValue] = useState<BundleInput | null>(null);
  const [selected, setSelected] = useState<BundleRow | null>(null);
  const [inquiryId, setInquiryId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const refresh = useCallback(async () => {
    const data = await api<Options>(""); setOptions(data); setValue((current) => current ?? blank(data)); return data;
  }, []);
  useEffect(() => {
    if (!checkAuth()) { router.replace("/admin"); return; }
    refresh().catch((error) => { setFailure(error.message); showToast(error.message, false); });
    const query = new URLSearchParams(window.location.search).get("inquiry"); if (query && /^\d+$/.test(query)) setInquiryId(query);
  }, [refresh, router, showToast]);
  async function run(work: () => Promise<void>) {
    setBusy(true); try { await work(); } catch (error) { showToast(error instanceof Error ? error.message : "The request failed.", false); } finally { setBusy(false); }
  }
  const cleaned = () => ({ ...value!, questions: value!.questions.filter((q) => q.label.trim()) });
  const save = () => run(async () => { const row = await api<BundleRow>("", { bundle: cleaned(), ...(selected ? { id: selected.id, expected_revision: selected.revision } : {}) }); setSelected(row); setValue(asInput(row)); await refresh(); showToast("Reusable bundle saved."); });
  const preview = () => run(async () => { const next = await api<Review>("/prepare", { action: "review", bundle: cleaned(), inquiry_id: Number(inquiryId), client_session_id: sessionId || null }); setReview(next); setRequestId(crypto.randomUUID()); });
  const prepare = () => run(async () => { await api("/prepare", { action: "prepare", review, request_id: requestId, reviewed: true }); await refresh(); setReview(null); showToast("Drafts prepared. Open the invoice and contract below to complete their review."); });
  return <main className="min-h-screen px-4 py-8 sm:px-8" style={{ background: C.page, color: C.ink }}><div className="mx-auto max-w-5xl space-y-7">
    <Link href="/admin" className="text-sm underline">← Admin</Link><header><h1 className="text-3xl font-semibold">Booking bundles</h1><p className="mt-2 text-sm" style={{ color: C.muted }}>Choose a package, agreement, payment schedule and session preparation together.</p></header>
    {!options || !value ? <p role="status">{failure || "Loading bundles…"}</p> : <>
      {review ? <BundleReview review={review} busy={busy} onBack={() => setReview(null)} onPrepare={prepare} /> : <section className="space-y-6 rounded-2xl border p-5 sm:p-8" style={{ background: C.white, borderColor: C.warmEdge }}>
        <label className="block text-sm">Reusable bundle<select className={inputClass} style={inputStyle} value={selected?.id ?? ""} onChange={(e) => { const row = options.bundles.find((b) => b.id === e.target.value); setSelected(row ?? null); setValue(row ? asInput(row) : blank(options)); }}><option value="">New bundle</option>{options.bundles.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <BundleFields value={value} onChange={setValue} packages={options.packages} templates={options.templates} galleries={options.galleries} />
        <button disabled={busy} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50" style={{ borderColor: C.warmEdge }} onClick={save}>{selected ? "Save reusable bundle" : "Save as reusable bundle"}</button>
        <hr style={{ borderColor: C.warmEdge }} /><label className="block text-sm">Booking<select className={inputClass} style={inputStyle} value={inquiryId} onChange={(e) => { setInquiryId(e.target.value); setSessionId(""); }}><option value="">Choose a booking</option>{options.inquiries.map((i) => <option key={i.id} value={i.id}>{i.name} · {i.session_date?.slice(0, 10) || "Date not set"} · {i.email}</option>)}</select></label>
        <label className="block text-sm">Client session<select className={inputClass} style={inputStyle} value={sessionId} onChange={(e) => setSessionId(e.target.value)}><option value="">Create a new session for this booking</option>{options.sessions.filter((s) => s.client_email.toLowerCase() === options.inquiries.find((i) => String(i.id) === inquiryId)?.email.toLowerCase()).map((s) => <option key={s.id} value={s.id}>{s.client_name} · {s.session_type} · {s.session_date?.slice(0, 10) || "Date not set"}</option>)}</select></label>
        <button disabled={busy || !inquiryId} onClick={preview} className="rounded-lg px-5 py-3 text-sm font-semibold disabled:opacity-50" style={{ background: C.proAccent, color: C.white }}>{busy ? "Working…" : "Review booking bundle"}</button>
      </section>}
      <section><h2 className="text-xl font-semibold">Prepared bookings</h2><p className="mt-2 text-sm">Open existing drafts and saved questionnaire answers. Preparation emails remain drafts until you send them from your email app.</p>
        <div className="mt-5 space-y-4">{options.preparations.length === 0 && <p className="text-sm">No bundles prepared yet.</p>}{options.preparations.map((p) => <PreparedBooking key={p.id} preparation={p} />)}</div>
      </section>
    </>}{notice}
  </div></main>;
}

function PreparedBooking({ preparation: p }: { preparation: Preparation }) {
  return <article className="rounded-xl border p-5" style={{ background: C.white, borderColor: C.warmEdge }}>
    <h3 className="font-semibold">{p.client_name}</h3><p className="text-sm" style={{ color: C.muted }}>{p.client_email}</p>
    <nav className="mt-3 flex flex-wrap gap-4 text-sm underline"><Link href={`/admin?tab=invoices&invoice=${p.invoice_id}`}>Invoice</Link><Link href={`/admin?tab=contracts&contract=${p.contract_id}`}>Contract</Link><Link href={`/admin/galleries/${p.gallery_id}`}>Gallery</Link><a href={`/api/admin/booking-bundles/${p.id}/email-draft`}>Download preparation email draft</a></nav>
    <details className="mt-4"><summary className="cursor-pointer text-sm">Preparation email and questionnaire {p.submitted_at ? "· answers received" : "· awaiting answers"}</summary><h4 className="mt-4 text-sm font-semibold">{p.prep_subject}</h4><p className="mt-2 whitespace-pre-wrap text-sm">{p.prep_message}</p><dl className="mt-4 space-y-3 text-sm">{p.questions.map((q) => <div key={q.id}><dt className="font-semibold">{q.label}</dt><dd className="mt-1 whitespace-pre-wrap">{p.answers[q.id] || "No answer yet"}</dd></div>)}</dl></details>
  </article>;
}
