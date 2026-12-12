import { formatCents } from "@/lib/invoices/money";
import { changed, type Detail, type Price } from "./shared";
import s from "./approval.module.css";

export function Summary({ detail, price, dirty }: { detail: Detail; price: Price | null; dirty: boolean }) {
  const saved = dirty ? null : detail.row;
  const total = price?.total ?? saved?.total;
  const deposit = price?.deposit ?? saved?.deposit;
  if (!total || !deposit) return null;
  return (
    <div aria-live="polite">
      <div className={s.summary}>
        <div>
          Total<strong>{formatCents(total)}</strong>
        </div>
        <div>
          Retainer<strong>{formatCents(deposit)}</strong>
        </div>
        <div>
          Balance<strong>{formatCents(total - deposit)}</strong>
        </div>
      </div>
      {price && (
        <div className={"my-3 " + s.muted}>
          <p>
            {price.items.map((i) => i.name + " " + (i.kind === "discount" ? "−" : "") + formatCents(i.unit_cents * i.quantity)).join(" · ")} ·
            Tax {formatCents(price.tax)}
          </p>
          <p>
            {price.duration} min · {price.schedule.map((i) => i.label + " due " + i.due_date).join(" · ")}
          </p>
          {(detail.row?.facts?.base != null || price.items[0].unit_cents !== price.card.base) && (
            <p>Standard base {formatCents(price.card.base)}</p>
          )}
        </div>
      )}
    </div>
  );
}

export function Documents({ detail, dirty }: { detail: Detail; dirty: boolean }) {
  const { row, preview, gallery, agreement } = detail;
  const doc = preview?.invoice;
  if (!row) return null;
  return (
    <>
      {row.source && (
        <details open={!!row.problem}>
          <summary>Gmail evidence · {row.source.status}</summary>
          {row.source.quoted != null && <p>Quoted total {formatCents(row.source.quoted)}</p>}
          {row.source.evidence.map((m) => (
            <div key={m.id} className="my-2">
              <p className={s.muted}>
                {m.direction} · {changed(m.at)}
              </p>
              <blockquote>{m.excerpt}</blockquote>
            </div>
          ))}
          {row.source.candidate && (
            <p>
              From Gmail ·{" "}
              {[row.source.candidate.date, row.source.candidate.time, row.source.candidate.location, row.source.candidate.packageKey].join(
                " · ",
              )}
            </p>
          )}
        </details>
      )}
      {preview && doc && !dirty && (
        <>
          <details>
            <summary>Invoice preview · #{doc.number}</summary>
            <p>
              {doc.client.name} · {doc.session.date} · {doc.session.time} PT · {doc.session.location}
            </p>
            {doc.lines.map((l, i) => (
              <p className="flex justify-between gap-3 my-2" key={i}>
                <span>
                  {l.quantity} × {l.name} {l.description}
                </span>
                <strong>
                  {l.discount ? "−" : ""}
                  {formatCents(l.amountCents)}
                </strong>
              </p>
            ))}
            <p>
              Tax {formatCents(doc.taxCents)} · Total {formatCents(doc.totalCents)}
            </p>
            {doc.payments.map((p) => (
              <p key={p.label}>
                {p.label} · {formatCents(p.amountCents)} due {p.dueDate}
              </p>
            ))}
            <p>{doc.notes}</p>
            <p>{doc.instructions.methods.map((m) => m.label + " " + m.handle).join(" · ")}</p>
          </details>
          <details>
            <summary>Contract preview</summary>
            <p className="whitespace-pre-wrap leading-relaxed max-w-prose">{preview.contract}</p>
          </details>
          {preview.blockers.map((msg) => (
            <p className={s.warn} key={msg}>
              {msg}
            </p>
          ))}
          <div className={"my-3 " + s.muted}>
            <p>Gallery · {gallery?.status === "draft" ? "Private draft, excluded from email" : (gallery?.status ?? "Check gallery")}</p>
            {row.intent && (
              <p>
                Agreement ·{" "}
                {agreement?.declined_at
                  ? "Declined"
                  : agreement?.completed_at
                    ? "Completed"
                    : agreement?.client_signed_at
                      ? "Signed"
                      : agreement?.status === "void"
                        ? "Void"
                        : "Awaiting signature"}{" "}
                · Invoice {doc.statusLabel} · {formatCents(doc.paidCents)} received · {formatCents(doc.outstandingCents)} outstanding · Session{" "}
                {gallery?.client_sessions?.current_status?.replaceAll("_", " ")}
              </p>
            )}
            <nav className="flex flex-wrap gap-5 mt-2">
              <a href={"/admin?tab=invoices&invoice=" + row.invoice_id}>Invoice</a>
              <a href={"/admin?tab=contracts&contract=" + row.contract_id}>Contract</a>
              {row.gallery_id && <a href={"/admin/galleries/" + row.gallery_id}>Gallery</a>}
            </nav>
          </div>
        </>
      )}
    </>
  );
}
