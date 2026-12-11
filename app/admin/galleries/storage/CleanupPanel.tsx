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
      const result = await galleryApi<{
        deleted_count: number;
        remaining: number;
        trash?: { failed: string[] };
      }>("/api/admin/galleries/maintenance", {
        action: "cleanup_browser_files",
      });
      if (result.trash?.failed.length)
        setError(
          "Some gallery files could not be removed. Automatic cleanup will retry; you can also retry here.",
        );
      setMessage(
        `${result.deleted_count} stored files removed. ${result.remaining ? "More batches are available; run cleanup again." : "No more batches are due now. Interrupted uploads may become eligible later."}`,
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section style={{ marginTop: 36 }}>
      <h2>Storage cleanup</h2>
      <p className={s.muted}>
        Finish confirmed gallery deletions and remove expired upload leftovers.
        Cleanup starts when you move a gallery to trash and retries
        automatically each day. This covers both workspaces and preserves active
        galleries. Earlier upload links must expire before the final database
        records are removed.
      </p>
      <button
        className={s.button}
        disabled={busy}
        style={{ marginTop: 16 }}
        onClick={() => void cleanup()}
      >
        {busy ? "Cleaning up…" : "Run storage cleanup"}
      </button>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {message && (
        <p role="status" className={s.notice}>
          {message}
        </p>
      )}
    </section>
  );
}
