"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Approval, Inquiry, flags } from "@/lib/bookingApprovals/model";
import { BUNDLE_PACKAGES } from "@/lib/bookingBundles/catalog";
import { formatCents } from "@/lib/invoices/money";
import { changed, href, labels, path, request, theme } from "./shared";
import s from "./approval.module.css";

type Item = Pick<Approval, "state" | "inquiry_id" | "total" | "deposit" | "updated_at" | "problem" | "facts"> & {
  inquiries: Inquiry;
  agreement: string | null;
  invoice: string | null;
  paid: number;
  gallery: string | null;
  session: string | null;
};
type Data = { mode: ReturnType<typeof flags>; rows: Item[]; people: Inquiry[]; bytes: number | null };
const priority = (r: Item) =>
  r.problem || ["failed", "sending", "unknown"].includes(r.state) ? 0 : r.state === "accepted" ? 3 : r.state === "ready" ? 1 : 2;
function Progress({ item: r }: { item: Item }) {
  if (r.state !== "accepted") return null;
  const paid = r.paid >= Number(r.total) ? "Paid" : r.paid >= Number(r.deposit) ? "Retainer received" : r.paid ? "Part paid" : "Retainer due";
  const contract = r.agreement === "sent" ? "Awaiting signature" : r.agreement;
  return (
    <p className={s.muted}>
      Agreement · {contract}
      <br />
      Invoice · {r.invoice === "void" ? "Void" : paid}
      <br />
      {r.session?.replaceAll("_", " ")} · Gallery {r.gallery}
    </p>
  );
}
function Row({ item: r }: { item: Item }) {
  const pkg = BUNDLE_PACKAGES.find((p) => p.key === r.facts?.packageKey);
  return (
    <li className={s.row}>
      <div>
        <a className="font-semibold" href={href(r.inquiry_id)}>
          {r.facts?.name ?? r.inquiries.name}
        </a>
        <p className={s.muted}>{pkg?.label ?? r.inquiries.session_type}</p>
      </div>
      <div>
        {r.facts ? r.facts.date + " · " + r.facts.time + " PT" : r.inquiries.session_date || "Date pending"}
        <p className={s.muted}>{r.facts?.location || r.inquiries.location}</p>
      </div>
      <div>
        {r.total ? formatCents(r.total) : "Price pending"}
        <p className={s.muted}>{r.deposit ? formatCents(r.deposit) + " initial" : ""}</p>
      </div>
      <div>
        <strong className={r.problem ? s.warn : r.state === "ready" ? s.good : ""}>{r.problem ? "Needs review" : labels[r.state]}</strong>
        <Progress item={r} />
        <p className={s.muted}>{changed(r.updated_at)}</p>
      </div>
    </li>
  );
}
export function Queue({ compact = false }: { compact?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    request<Data>(compact ? "?compact=1" : "")
      .then(setData)
      .catch((err) => setError(err.message));
  }, [compact]);
  if (error)
    return (
      <p role="alert">
        {error} <a href={path}>Reload approvals</a>
      </p>
    );
  if (!data?.mode?.enabled)
    return compact ? null : <p>{data ? "Booking approvals are paused. Standalone editors remain available." : "Loading approvals…"}</p>;
  const rows = [...data.rows].sort((a, b) => priority(a) - priority(b));
  const ready = rows.filter((r) => r.state === "ready").length;
  const review = rows.filter((r) => r.state === "review" || r.problem).length;
  return (
    <section className={s.surface + " " + (compact ? s.compact : "")} style={theme}>
      <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
        <div>
          <h2 className="text-xl font-semibold">Booking approvals</h2>
          <p className={s.muted}>
            {ready} ready · {review} need review · {rows.filter((r) => ["failed", "sending", "unknown"].includes(r.state)).length} delivery
            issues · {rows.length} total
          </p>
        </div>
        {compact ? <a href={path}>Open queue</a> : <a href="/admin/booking-bundles">Booking presets</a>}
      </div>
      {!compact && (
        <label className="mb-6">
          Review or sync a CRM inquiry
          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) window.location.assign(href(Number(e.target.value)));
            }}
          >
            <option value="">Choose a client and session</option>
            {data.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.session_date || "Undated"} · #{p.id}
              </option>
            ))}
          </select>
        </label>
      )}
      {rows.length ? (
        <ul>
          {rows.slice(0, compact ? 4 : rows.length).map((r) => (
            <Row key={r.inquiry_id} item={r} />
          ))}
        </ul>
      ) : (
        <p className={s.muted}>Choose an inquiry in the queue to check Gmail or prepare the booking manually.</p>
      )}
      {!compact && data.bytes != null && (
        <p className={"mt-6 " + (data.bytes >= 70e9 ? s.warn : s.muted)}>
          <Link href="/admin/galleries">Gallery storage</Link> · {(data.bytes / 1e9).toFixed(1)} GB of the 100 GB target
          {data.bytes >= 100e9
            ? " · Storage target reached. Review the archive."
            : data.bytes >= 95e9
              ? " · Review archive options before uploading."
              : data.bytes >= 85e9
                ? " · Check upcoming uploads."
                : ""}
        </p>
      )}
    </section>
  );
}
export function BookingLink({ id }: { id: string }) {
  const [link, setLink] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    request<{ inquiry_id: number } | null>("?document=" + id)
      .then((r) => {
        if (active) setLink(r?.inquiry_id ?? null);
      })
      .catch(() => console.error("[booking-approvals] link lookup failed"));
    return () => {
      active = false;
    };
  }, [id]);
  return link ? (
    <a className="text-sm underline block py-2" href={href(link)}>
      Review linked booking and edit both drafts
    </a>
  ) : null;
}
