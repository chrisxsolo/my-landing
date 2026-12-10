"use client";
import { useState } from "react";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import { s } from "../ui";

export default function CleanupPanel() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function cleanup() {
    setBusy(true);
    setError("");
    try {
      const result = await galleryApi<{ deleted_count: number; remaining: number }>(
        "/api/admin/galleries/maintenance", { action: "cleanup_browser_files" },
      );
      setMessage(`${result.deleted_count} leftover files removed. ${result.remaining ? "More batches are available; run cleanup again." : "No more batches are due now. Interrupted uploads may become eligible later."}`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section style={{ marginTop: 36 }}>
      <h2>Upload cleanup</h2>
      <p className={s.muted}>
        Remove expired, unfinished previews and leftovers from galleries you
        already permanently deleted. This covers both workspaces and preserves
        active gallery files. Each click checks a small batch; recently
        interrupted uploads need time before cleanup is safe.
      </p>
      <button className={s.button} disabled={busy} style={{ marginTop: 16 }} onClick={() => void cleanup()}>
        {busy ? "Cleaning up…" : "Clean up leftover uploads"}
      </button>
      {error && <p role="alert" className={s.error}>{error}</p>}
      {message && <p role="status" className={s.notice}>{message}</p>}
    </section>
  );
}
