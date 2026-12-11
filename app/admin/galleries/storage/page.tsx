"use client";
import { useCallback, useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  galleryApi,
  errorMessage,
  bytesLabel,
} from "@/lib/galleries/client/api";
import { monthlyStorageHistory } from "@/lib/galleries/storageHistory";
import type { StorageRow } from "@/lib/galleries/reporting";
import { Shell, Field, s } from "../ui";
import CleanupPanel from "./CleanupPanel";
interface Settings {
  storage_price: number;
  operations_estimate: number;
  processing_estimate: number;
  compute_estimate: number;
  alert_gb: number | null;
  alert_cost: number | null;
}
interface Report {
  hosting?: { provider: string; bucket: string; url: string } | null;
  rows: (StorageRow & { bytes: number })[];
  clients: { name: string; email: string; bytes: number }[];
  bytes: number;
  settings: Settings | null;
  storage_cost: number | null;
  estimated_total: number | null;
  history: { day: string; bytes: number }[];
  alerts: string[];
}
const emptySettings: Settings = {
  storage_price: 0,
  operations_estimate: 0,
  processing_estimate: 0,
  compute_estimate: 0,
  alert_gb: null,
  alert_cost: null,
};
const costFields = [
  ["storage_price", "Storage rate · USD / GB / month"],
  ["operations_estimate", "Monthly object operations budget · USD"],
  ["processing_estimate", "Monthly image processing budget · USD"],
  ["compute_estimate", "Monthly hosting compute budget · USD"],
  ["alert_gb", "Storage alert threshold · GB"],
  ["alert_cost", "Monthly estimate alert threshold · USD"],
] as const;
export default function StoragePage() {
  const [practice, setPractice] = useState(false);
  const [report, setReport] = useState<Report>();
  const [settings, setSettings] = useState<Settings>(emptySettings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const generation = useRef(0);
  const workspace = useRef(practice);
  const load = useCallback(async () => {
    if (workspace.current !== practice) return;
    const current = ++generation.current;
    try {
      const result = await galleryApi<Report>(
        `/api/admin/galleries/storage?practice=${practice}`,
      );
      if (current !== generation.current || workspace.current !== practice)
        return;
      setError("");
      setReport(result);
      setSettings(result.settings ?? emptySettings);
    } catch (e) {
      if (current === generation.current && workspace.current === practice)
        setError(errorMessage(e));
    }
  }, [practice]);
  useEffect(() => {
    void load();
  }, [load]);
  function chooseWorkspace(value: boolean) {
    workspace.current = value;
    generation.current++;
    setReport(undefined);
    setError("");
    setPractice(value);
  }
  async function save(snapshot = false) {
    setBusy(true);
    setError("");
    try {
      await galleryApi(
        "/api/admin/galleries/storage",
        snapshot ? { practice } : settings,
        snapshot ? "POST" : "PUT",
      );
      await load();
      if (workspace.current === practice)
        setToast(
          snapshot ? "Today’s observed usage saved" : "Estimate settings saved",
        );
    } catch (e) {
      if (workspace.current === practice) setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell>
      <Link href="/admin/galleries" className={s.small}>
        ← Client Galleries
      </Link>
      <div className={s.top} style={{ marginTop: 24 }}>
        <div>
          <p className={s.eyebrow}>Gallery hosting</p>
          <h1 className={s.heading}>Storage & costs</h1>
        </div>
        <select
          aria-label="Storage workspace"
          className={s.input}
          style={{ width: "auto" }}
          value={String(practice)}
          onChange={(e) => chooseWorkspace(e.target.value === "true")}
        >
          <option value="false">Client galleries</option>
          <option value="true">Practice workspace</option>
        </select>
      </div>
      <p className={s.muted}>
        Tracked gallery files, including retained trash and known ZIPs. This is
        an application estimate, not a Cloudflare bill or complete bucket
        inventory. Unreferenced files and incomplete uploads may use additional
        storage.
      </p>
      {error && (
        <p role="alert" className={s.error}>
          {error}{" "}
          <button
            onClick={() => void load().catch((e) => setError(errorMessage(e)))}
          >
            Retry
          </button>
        </p>
      )}
      {toast && (
        <p role="status" className={s.notice}>
          {toast}
        </p>
      )}
      {report?.hosting && (
        <section className={s.notice} style={{ marginBottom: 24 }}>
          <h2>Photo hosting · {report.hosting.provider}</h2>
          <p style={{ margin: "8px 0 14px" }}>
            Bucket: {report.hosting.bucket}. Open the bucket to inspect your
            photo files, storage usage, and R2 settings.
          </p>
          <a
            className={s.button}
            href={report.hosting.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open R2 photo storage ↗
          </a>
        </section>
      )}
      {report && (
        <>
          {report.alerts.map((alert) => (
            <p role="alert" className={s.notice} key={alert}>
              {alert}
            </p>
          ))}
          <div className={s.metrics}>
            {[
              ["Tracked storage", bytesLabel(report.bytes)],
              ["Galleries", report.rows.length],
              [
                "Storage estimate",
                report.storage_cost === null
                  ? "Not configured"
                  : `$${report.storage_cost.toFixed(2)} / mo`,
              ],
              [
                "Total budget estimate",
                report.estimated_total === null
                  ? "Not configured"
                  : `$${report.estimated_total.toFixed(2)} / mo`,
              ],
            ].map(([label, value]) => (
              <div className={s.metric} key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <h2>Largest galleries</h2>
          <div style={{ overflowX: "auto", margin: "20px 0 36px" }}>
            <table style={{ width: "100%", textAlign: "left", fontSize: 13 }}>
              <thead>
                <tr>
                  {[
                    "Gallery",
                    "Originals",
                    "Previews",
                    "Thumbnails",
                    "Web downloads",
                    "ZIPs",
                    "Total",
                  ].map((label) => (
                    <th key={label} style={{ padding: 10 }}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <tr key={row.id}>
                    <td style={{ padding: 10 }}>
                      <Link href={`/admin/galleries/${row.id}`}>
                        {row.title}
                      </Link>
                      <small style={{ display: "block" }}>{row.status}</small>
                    </td>
                    {[
                      row.originals,
                      row.previews,
                      row.thumbnails,
                      row.web,
                      row.zips,
                      row.bytes,
                    ].map((bytes, i) => (
                      <td style={{ padding: 10, whiteSpace: "nowrap" }} key={i}>
                        {bytesLabel(Number(bytes))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>Usage by client contact</h2>
          <p className={s.muted}>
            Grouped by the gallery’s saved contact email for reporting only.
          </p>
          <ul style={{ margin: "16px 0 36px" }}>
            {report.clients.map((row, i) => (
              <li key={`${row.email}-${i}`} style={{ padding: "10px 0" }}>
                {row.name} {row.email && `· ${row.email}`}{" "}
                <strong>{bytesLabel(row.bytes)}</strong>
              </li>
            ))}
          </ul>
          <h2>Observed usage history</h2>
          <p className={s.muted}>
            Save an observation to compare usage over time. Only recorded days
            are shown; earlier growth is not estimated.
          </p>
          <button
            className={s.button}
            style={{ margin: "15px 0" }}
            disabled={busy}
            onClick={() => void save(true)}
          >
            Record today’s usage
          </button>
          <h3>Monthly observed change</h3>
          <ul>
            {monthlyStorageHistory(report.history).map((row) => (
              <li key={row.month} style={{ padding: "10px 0" }}>
                {row.month} · {bytesLabel(row.bytes)} ·{" "}
                {row.change === null
                  ? "Insufficient history"
                  : `${row.change >= 0 ? "+" : "−"}${bytesLabel(Math.abs(row.change))} observed from ${row.from} to ${row.through}`}
              </li>
            ))}
          </ul>
          {!report.history.length && (
            <p className={s.muted}>
              Insufficient history. Record today’s usage to start.
            </p>
          )}
          <details style={{ marginTop: 16 }}>
            <summary>All recorded days</summary>
            <ul>
              {report.history.map((row) => (
                <li key={row.day}>
                  {row.day} · {bytesLabel(Number(row.bytes))}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      <section style={{ marginTop: 36 }}>
        <h2>Cost estimates & alerts</h2>
        <p className={s.muted}>
          Enter your current storage rate and monthly budgets. Operations,
          processing, and compute are manually entered estimates. Thresholds
          display alerts here and never delete photographs.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          style={{ marginTop: 24 }}
        >
          <div className={s.form}>
            {costFields.map(([key, label]) => (
              <Field key={key} label={label}>
                <input
                  type="number"
                  min={key.startsWith("alert") ? "0.01" : "0"}
                  step="any"
                  className={s.input}
                  value={settings[key] ?? ""}
                  onChange={(e) =>
                    setSettings((old) => ({
                      ...old,
                      [key]:
                        e.target.value === "" && key.startsWith("alert")
                          ? null
                          : Number(e.target.value),
                    }))
                  }
                />
              </Field>
            ))}
          </div>
          <button
            className={`${s.button} ${s.primary}`}
            disabled={busy}
            style={{ marginTop: 24 }}
          >
            Save estimates
          </button>
        </form>
      </section>
      <CleanupPanel />
    </Shell>
  );
}
