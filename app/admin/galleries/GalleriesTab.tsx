"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import Link from "next/link";
import { galleryApi, bytesLabel } from "@/lib/galleries/client/api";
import NewGallery, { type GalleryOptions } from "./NewGallery";
import details from "./details.module.css";
import { Shell, s, type Toast } from "./ui";
import { useGalleryDashboard } from "./useGalleryDashboard";
export default function GalleriesTab({
  showToast,
  inquiryId = "",
}: {
  showToast: Toast;
  inquiryId?: string;
}) {
  const [options, setOptions] = useState<GalleryOptions>();
  const [create, setCreate] = useState(false);
  const [list, setList] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [filters, setFilters] = useState({
    inquiry_id: inquiryId,
    q: "",
    status: "all",
    practice: "false",
    category: "",
    year: "",
    client: "",
    session_from: "",
    session_to: "",
    created_from: "",
  });
  const { data, error, loading, more, reset, checkedAt } = useGalleryDashboard(
    filters,
    refresh,
    showToast,
  );
  const change = (key: keyof typeof filters, value: string) => {
    if (filters[key] === value) return;
    reset();
    setFilters((old) => ({ ...old, [key]: value }));
  };
  useEffect(() => {
    galleryApi<GalleryOptions>("/api/admin/galleries/options")
      .then(setOptions)
      .catch((e) => {
        console.error("[galleries] options", e);
      });
  }, []);
  const m = data?.metrics;
  return (
    <Shell>
      <div className={s.top}>
        <div>
          <p className={s.eyebrow}>SoloXSnaps / Client work</p>
          <h1 className={s.heading}>Client Galleries</h1>
          <p className={s.muted} style={{ marginTop: 10 }}>
            Beautiful photographs. Thoughtfully delivered.
          </p>
        </div>
        <button
          className={`${s.button} ${s.primary}`}
          onClick={() => setCreate(true)}
        >
          ＋ New gallery
        </button>
      </div>
      {inquiryId && (
        <p className={s.notice}>
          Galleries linked to inquiry #{inquiryId}.{" "}
          <Link href="/admin/galleries">View all galleries</Link>
        </p>
      )}
      <div className={s.actions}>
        <Link className={s.button} href="/admin/galleries/storage">
          Storage & costs
        </Link>
        <button
          className={`${s.button} ${filters.practice === "false" ? s.primary : ""}`}
          onClick={() => change("practice", "false")}
        >
          Client galleries
        </button>
        <button
          className={`${s.button} ${filters.practice === "true" ? s.primary : ""}`}
          onClick={() => change("practice", "true")}
        >
          Practice workspace
        </button>
      </div>
      <div className={s.metrics}>
        {[
          ["Published", m?.published],
          ["Drafts", m?.draft],
          ["Archived", m?.archived],
          ["Photographs", m?.photos],
          ["Storage", m ? bytesLabel(m.storage_bytes ?? 0) : undefined],
        ].map(([label, value]) => (
          <div className={s.metric} key={label}>
            <span>{label}</span>
            <strong>{value ?? "—"}</strong>
          </div>
        ))}
      </div>
      {m?.estimated_storage_cost != null && (
        <p className={`${s.muted} ${s.small}`}>
          Estimated storage: ${m.estimated_storage_cost.toFixed(2)} / month ·
          excludes requests and transfer
        </p>
      )}
      <div className={s.filters}>
        <input
          type="search"
          aria-label="Search galleries"
          className={s.input}
          placeholder="Search galleries or clients"
          value={filters.q}
          onChange={(e) => change("q", e.target.value)}
        />
        <select
          aria-label="Gallery status"
          className={s.input}
          value={filters.status}
          onChange={(e) => change("status", e.target.value)}
        >
          {["all", "draft", "published", "archived", "expired", "deleted"].map(
            (status) => (
              <option key={status} value={status}>
                {status === "all"
                  ? "All statuses"
                  : status === "deleted"
                    ? "Trash"
                    : status[0].toUpperCase() + status.slice(1)}
              </option>
            ),
          )}
        </select>
        <select
          aria-label="Category"
          className={s.input}
          value={filters.category}
          onChange={(e) => change("category", e.target.value)}
        >
          <option value="">All categories</option>
          {options?.categories.map((row) => (
            <option value={row.slug} key={row.slug}>
              {row.name}
            </option>
          ))}
        </select>
        <button
          className={s.button}
          onClick={() => setAdvanced(!advanced)}
          aria-expanded={advanced}
        >
          Filters {advanced ? "−" : "＋"}
        </button>
        <div className={s.actions} style={{ marginLeft: "auto" }}>
          <button
            aria-label="Grid view"
            aria-pressed={!list}
            className={s.button}
            onClick={() => setList(false)}
          >
            ▦
          </button>
          <button
            aria-label="List view"
            aria-pressed={list}
            className={s.button}
            onClick={() => setList(true)}
          >
            ☰
          </button>
        </div>
      </div>
      {advanced && (
        <div className={s.form} style={{ marginBottom: 24 }}>
          <label className={s.field}>
            Client email
            <input
              type="email"
              className={s.input}
              value={filters.client}
              onChange={(e) => change("client", e.target.value)}
              list="gallery-client-emails"
            />
            <datalist id="gallery-client-emails">
              {options?.clients.map((row) => (
                <option key={row.email} value={row.email}>
                  {row.name}
                </option>
              ))}
            </datalist>
          </label>
          <label className={s.field}>
            Session year
            <input
              inputMode="numeric"
              maxLength={4}
              className={s.input}
              value={filters.year}
              onChange={(e) =>
                change("year", e.target.value.replace(/\D/g, ""))
              }
            />
          </label>
          {(
            [
              ["session_from", "Session from"],
              ["session_to", "Session through"],
              ["created_from", "Created since"],
            ] as const
          ).map(([key, label]) => (
            <label className={s.field} key={key}>
              {label}
              <input
                type="date"
                className={s.input}
                value={filters[key]}
                onChange={(e) => change(key, e.target.value)}
              />
            </label>
          ))}
        </div>
      )}
      {error && (
        <div role="alert" className={s.error}>
          {error}{" "}
          <button onClick={() => setRefresh((n) => n + 1)}>Retry</button>
        </div>
      )}
      <div className={s.top} style={{ marginBottom: 18 }}>
        <p className={s.muted}>
          {loading ? "Loading galleries…" : `${data?.total ?? 0} galleries`}
        </p>
        <span className={s.small}>Most recently updated</span>
      </div>
      {!loading && !data?.galleries.length && !error ? (
        <div className={s.empty}>
          <span style={{ fontSize: 35 }}>▧</span>
          <h2>A place for every story</h2>
          <p>
            {Object.values(filters).some(
              (v) => v && v !== "all" && v !== "false",
            )
              ? "No galleries match these filters. Adjust your search or create a new gallery."
              : "Create your first client gallery, add their photographs, and share when everything is ready."}
          </p>
          <button
            className={`${s.button} ${s.primary}`}
            onClick={() => setCreate(true)}
          >
            Create gallery
          </button>
        </div>
      ) : (
        <div className={list ? s.list : s.cards}>
          {data?.galleries.map((gallery) => (
            <Link
              key={gallery.id}
              href={`/admin/galleries/${gallery.id}`}
              className={s.card}
            >
              <div className={s.cover}>
                {gallery.cover_url ? (
                  <img src={gallery.cover_url} alt="" loading="lazy" />
                ) : (
                  <span className={s.muted} style={{ fontSize: 28 }}>
                    ▧
                  </span>
                )}
              </div>
              <div className={s.cardBody}>
                <div
                  className={s.actions}
                  style={{ justifyContent: "space-between", marginBottom: 12 }}
                >
                  <span className={s.badge}>
                    {gallery.status === "published" &&
                    gallery.expires_at &&
                    Date.parse(gallery.expires_at) < checkedAt
                      ? "Expired"
                      : gallery.status}
                  </span>
                  {gallery.is_practice && (
                    <span className={s.small}>Practice</span>
                  )}
                </div>
                <h2>{gallery.title}</h2>
                <p className={`${s.muted} ${s.small}`}>
                  {gallery.client_name || "Standalone gallery"}
                  {gallery.session_date &&
                    ` · ${new Date(`${gallery.session_date}T12:00:00`).toLocaleDateString()}`}
                </p>
                <p
                  className={`${s.muted} ${s.small}`}
                  style={{ marginTop: 14 }}
                >
                  {gallery.photo_count ?? 0} photographs ·{" "}
                  {bytesLabel(gallery.storage_bytes ?? 0)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
      {data?.next != null && (
        <button
          className={s.button}
          style={{ marginTop: 25 }}
          disabled={loading}
          onClick={() => void more()}
        >
          Load more galleries
        </button>
      )}
      {!!data?.recent.length && (
        <section className={details.activity}>
          <p className={s.eyebrow}>Recent activity</p>
          <ul>
            {data.recent.slice(0, 5).map((row) => (
              <li key={row.id}>
                <span>
                  {row.client_galleries.title} ·{" "}
                  {row.event.replaceAll("_", " ")}
                </span>
                <time className={s.muted}>
                  {new Date(row.created_at).toLocaleDateString()}
                </time>
              </li>
            ))}
          </ul>
        </section>
      )}
      {create && (
        <NewGallery close={() => setCreate(false)} showToast={showToast} />
      )}
    </Shell>
  );
}
