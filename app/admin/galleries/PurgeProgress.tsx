"use client";
import { useEffect, useRef, useState } from "react";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import { s, type Toast } from "./ui";
export default function PurgeProgress({
  id,
  complete,
  showToast,
}: {
  id: string;
  complete: () => void;
  showToast: Toast;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function run() {
    const active = new AbortController();
    controller.current = active;
    setBusy(true);
    try {
      while (!active.signal.aborted) {
        const result = await galleryApi<{
          status: "purging" | "waiting" | "complete";
          deleted_count: number;
          retry_after?: number;
        }>(
          `/api/admin/galleries/${id}/purge`,
          { action: "continue" },
          "POST",
          active.signal,
        );
        if (result.status === "complete") {
          showToast("Gallery permanently deleted");
          complete();
          return;
        }
        if (result.status === "waiting") {
          setMessage(
            `Files removed. Waiting for earlier upload links to expire; return in about ${Math.ceil((result.retry_after ?? 60) / 60)} minutes to finish cleanup.`,
          );
          break;
        }
        setMessage(
          `Removed another ${result.deleted_count} files. Keep this tab open to continue.`,
        );
      }
    } catch (e) {
      if (!active.signal.aborted) showToast(errorMessage(e), false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={s.notice}>
      <p>
        Permanent deletion was already confirmed. Cleanup runs while this page
        stays open; you can resume it here after an interruption.
      </p>
      {message && <p role="status">{message}</p>}
      <button
        className={`${s.button} ${s.danger}`}
        disabled={busy}
        onClick={() => void run()}
      >
        {busy ? "Deleting files…" : "Continue permanent deletion"}
      </button>
    </section>
  );
}
