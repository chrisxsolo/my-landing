import Link from "next/link";
import { C } from "@/lib/colors";
import type { BookingPreparation } from "@/lib/bookingBundles/schema";

export type Preparation = BookingPreparation & { id: string; invoice_id: string | null; contract_id: string | null; gallery_id: string | null; client_name: string; client_email: string; prep_subject: string };

export function PreparedBooking({ preparation: p }: { preparation: Preparation }) {
  return <article className="rounded-xl border p-5" style={{ background: C.white, borderColor: C.warmEdge }}>
    <h3 className="font-semibold">{p.client_name}</h3><p className="text-sm" style={{ color: C.muted }}>{p.client_email}</p>
    <nav className="mt-3 flex flex-wrap gap-4 text-sm underline">
      {p.invoice_id && <Link href={`/admin?tab=invoices&invoice=${p.invoice_id}`}>Invoice</Link>}
      {p.contract_id && <Link href={`/admin?tab=contracts&contract=${p.contract_id}`}>Contract</Link>}
      {p.gallery_id && <Link href={`/admin/galleries/${p.gallery_id}`}>Gallery</Link>}
      {p.invoice_id && <a href={`/api/admin/booking-bundles/${p.id}/email-draft`}>Download preparation email draft</a>}
    </nav>
    {(!p.invoice_id || !p.contract_id || !p.gallery_id) && <p className="mt-3 text-sm" style={{ color: C.muted }}>Some linked records were removed. Your preparation details and saved answers are retained below.</p>}
    <details className="mt-4"><summary className="cursor-pointer text-sm">Preparation email and questionnaire {p.submitted_at ? "· answers received" : "· awaiting answers"}</summary><h4 className="mt-4 text-sm font-semibold">{p.prep_subject}</h4><p className="mt-2 whitespace-pre-wrap text-sm">{p.prep_message}</p><dl className="mt-4 space-y-3 text-sm">{p.questions.map((q) => <div key={q.id}><dt className="font-semibold">{q.label}</dt><dd className="mt-1 whitespace-pre-wrap">{p.answers[q.id] || "No answer yet"}</dd></div>)}</dl></details>
  </article>;
}
