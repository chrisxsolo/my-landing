"use client";
import { PT } from "@/lib/pacific";
import { useEffect, useState } from "react";
import Link from "next/link";
import { galleryApi, bytesLabel } from "@/lib/galleries/client/api";
import NewGallery, { type GalleryOptions } from "./NewGallery";
import layout from "./dashboard.module.css";
import details from "./details.module.css";
import { Shell, s, type Toast } from "./ui";
import { useGalleryDashboard } from "./useGalleryDashboard";
import { InvoiceLightTheme } from "../invoices/InvoiceWorkspace";
import { BulkToolbar } from "../bulk/BulkToolbar";
import { useBulkSelection } from "../bulk/useBulkSelection";
import { SavedViews } from "../views/SavedViews";
import { GALLERY_VIEW_DEFAULTS, useGalleryView } from "./useGalleryView";
import { useGalleryUndo } from "./useGalleryUndo";
import { useGalleryBulkUndo } from "./useGalleryBulkUndo";
import { GalleryUndoNotice } from "./GalleryUndoNotice";
import { GalleryDashboardCard } from "./GalleryDashboardCard";
export default function GalleriesTab({
  showToast,
  inquiryId = "",
}: {
  showToast: Toast;
  inquiryId?: string;
}) {
  const [options, setOptions] = useState<GalleryOptions>();
  const [create, setCreate] = useState(false);

  const [refresh, setRefresh] = useState(0);
  const { remembered, filters } = useGalleryView(inquiryId);
  const list = remembered.view.layout === "list";
  const advanced = remembered.view.advanced === "true";
  const setList = (value: boolean) =>
    remembered.setView((old) => ({ ...old, layout: value ? "list" : "grid" }));
  const setAdvanced = (value: boolean) => remembered.setView((old) => ({ ...old, advanced: String(value) }));
  const undo = useGalleryUndo(() => setRefresh((n) => n + 1), showToast);
  const bulk = useGalleryBulkUndo(undo.offer);
  const { data, error, loading, more, reset, checkedAt } = useGalleryDashboard(
    filters,
    refresh,
    showToast,
    remembered.ready,
  );
  const selection = useBulkSelection(data?.galleries ?? [], JSON.stringify(filters));
  const change = (key: keyof typeof GALLERY_VIEW_DEFAULTS, value: string) => {
    if (remembered.view[key] === value) return;
    reset();
    remembered.setView((old) => ({ ...old, [key]: value }));
  };
  useEffect(() => {
    galleryApi<GalleryOptions>("/api/admin/galleries/options")
      .then(setOptions)
      .catch((e) => {
        console.error("[galleries] options", e);
      });
  }, []);
  const activeFilterCount = [
    filters.category,
    filters.client,
    filters.year,
    filters.session_from,
    filters.session_to,
    filters.created_from,
  ].filter(Boolean).length;
  const m = data?.metrics;
  return (
    <Shell>
      <header className={layout.headingRow}>
        <h1 className={s.heading}>Client Galleries</h1>
        <button className={`${s.button} ${s.primary}`} onClick={() => setCreate(true)}>
          + New gallery
        </button>
      </header>
      {inquiryId && (
        <p className={s.notice}>
          Galleries linked to inquiry #{inquiryId}. <Link href="/admin/galleries">View all galleries</Link>
        </p>
      )}
      <div className={layout.workspace} aria-label="Gallery workspace">
        <button aria-pressed={filters.practice === "false"} onClick={() => change("practice", "false")}>
          Client galleries
        </button>
        <button aria-pressed={filters.practice === "true"} onClick={() => change("practice", "true")}>
          Practice workspace
        </button>
      </div>
      <div className={layout.libraryTools}>
        <details className={layout.summary}>
          <summary>Gallery overview &amp; storage</summary>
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
              Estimated storage: ${m.estimated_storage_cost.toFixed(2)} / month · excludes requests and
              transfer
            </p>
          )}
          <Link className={layout.storageLink} href="/admin/galleries/storage">
            Storage &amp; costs →
          </Link>
        </details>
        <details className={layout.summary}>
          <summary>Saved views</summary>
          <SavedViews
            light
            state={{
              ...remembered,
              applyView: (value) => {
                reset();
                remembered.applyView(value);
              },
            }}
            presets={[
              { name: "Published galleries", value: { ...GALLERY_VIEW_DEFAULTS, status: "published" } },
            ]}
          />
        </details>
      </div>
      <div className={layout.toolbar}>
        <input
          type="search"
          aria-label="Search galleries"
          className={s.input}
          placeholder="Gallery or client name"
          value={filters.q}
          onChange={(e) => change("q", e.target.value)}
        />
        <button className={s.button} onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}>
          Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""} {advanced ? "−" : "＋"}
        </button>
        <div className={s.actions} style={{ gap: 0 }}>
          <button
            aria-label="Grid view"
            aria-pressed={!list}
            className={s.button}
            onClick={() => setList(false)}
          >
            <span aria-hidden="true" className={layout.gridIcon} />
          </button>
          <button
            aria-label="List view"
            aria-pressed={list}
            className={s.button}
            onClick={() => setList(true)}
          >
            <span aria-hidden="true" className={layout.listIcon} />
          </button>
        </div>
      </div>
      {advanced && (
        <div className={layout.filterPanel}>
          <div className={s.form}>
            <label className={s.field}>
              Category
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
            </label>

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
                onChange={(e) => change("year", e.target.value.replace(/\D/g, ""))}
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
        </div>
      )}
      {error && (
        <div role="alert" className={s.error}>
          {error} <button onClick={() => setRefresh((n) => n + 1)}>Retry</button>
        </div>
      )}
      <div className={layout.resultRow}>
        <p className={s.muted}>{loading ? "Loading galleries…" : `${data?.total ?? 0} galleries`}</p>
        <select
          aria-label="Gallery status"
          className={s.input}
          value={filters.status}
          onChange={(e) => change("status", e.target.value)}
        >
          {["all", "draft", "published", "archived", "expired", "deleted"].map((status) => (
            <option key={status} value={status}>
              {status === "all"
                ? "All statuses"
                : status === "deleted"
                  ? "Trash"
                  : status[0].toUpperCase() + status.slice(1)}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort galleries"
          className={s.input}
          value={filters.sort}
          onChange={(event) => change("sort", event.target.value)}
        >
          <option value="updated">Last updated</option>
          <option value="newest">Newest galleries</option>
          <option value="title">Title A–Z</option>
          <option value="session">Session date</option>
        </select>
      </div>
      <InvoiceLightTheme.Provider value={true}>
        <fieldset className={layout.bulk} disabled={undo.busy}>
          <BulkToolbar
            noun="galleries"
            visibleCount={data?.galleries.length ?? 0}
            selection={selection}
            actions={bulk.actions}
            onCompleted={bulk.completed}
            label={(gallery) => gallery.title}
            onChanged={() => setRefresh((n) => n + 1)}
            showToast={showToast}
          />
        </fieldset>
      </InvoiceLightTheme.Provider>
      <GalleryUndoNotice undo={undo} />
      {!loading && !data?.galleries.length && !error ? (
        <div className={s.empty}>
          <span style={{ fontSize: 35 }}>▧</span>
          <h2>No galleries found</h2>
          <p>
            {Object.entries(filters).some(
              ([key, value]) => key !== "sort" && value && value !== "all" && value !== "false",
            )
              ? "No galleries match these filters. Adjust your search or create a new gallery."
              : "Create your first client gallery, add their photographs, and share when everything is ready."}
          </p>
          <button className={`${s.button} ${s.primary}`} onClick={() => setCreate(true)}>
            Create gallery
          </button>
        </div>
      ) : (
        <div className={list ? s.list : s.cards}>
          {data?.galleries.map((gallery) => (
            <GalleryDashboardCard
              key={gallery.id}
              gallery={gallery}
              checkedAt={checkedAt}
              checked={selection.has(gallery.id)}
              disabled={selection.busy || undo.busy}
              onSelect={() => selection.toggle(gallery.id)}
              showToast={showToast}
            />
          ))}
        </div>
      )}

      {data?.next != null && (
        <button className={s.button} style={{ marginTop: 25 }} disabled={loading} onClick={() => void more()}>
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
                  {row.client_galleries.title} · {row.event.replaceAll("_", " ")}
                </span>
                <time className={s.muted}>{new Date(row.created_at).toLocaleDateString("en-US", { timeZone: PT })}</time>
              </li>
            ))}
          </ul>
        </section>
      )}
      {create && <NewGallery close={() => setCreate(false)} showToast={showToast} />}
    </Shell>
  );
}
