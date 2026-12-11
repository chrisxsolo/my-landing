"use client";
import { useEffect, useRef, useState } from "react";
import {
  galleryApi,
  GalleryApiError,
  errorMessage,
} from "@/lib/galleries/client/api";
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
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("Removing stored files…");
  const [retry, setRetry] = useState(0);
  const callbacks = useRef({ complete, showToast });
  useEffect(() => {
    callbacks.current = { complete, showToast };
  });
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      callbacks.current.showToast(
        "Gallery and stored photos permanently deleted",
      );
      callbacks.current.complete();
    };
    async function run() {
      setBusy(true);
      try {
        while (!controller.signal.aborted) {
          const result = await galleryApi<{
            status: "purging" | "waiting" | "complete";
            deleted_count: number;
            retry_after?: number;
          }>(
            `/api/admin/galleries/${id}/purge`,
            { action: "continue" },
            "POST",
            controller.signal,
          );
          if (controller.signal.aborted) return;
          if (result.status === "complete") {
            done();
            return;
          }
          if (result.status === "waiting") {
            setMessage(
              `Stored files removed. Finishing cleanup after earlier upload links expire (about ${Math.ceil((result.retry_after ?? 60) / 60)} minutes).`,
            );
            timer = setTimeout(
              () => setRetry((value) => value + 1),
              Math.max(5, result.retry_after ?? 60) * 1000,
            );
            return;
          }
          setMessage(
            `Removed another ${result.deleted_count} stored files. Cleanup is continuing…`,
          );
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof GalleryApiError && error.status === 404) {
          done();
          return;
        }
        callbacks.current.showToast(errorMessage(error), false);
        setMessage(
          "Cleanup was interrupted. Retry here, or automatic cleanup will resume it.",
        );
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void run();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, retry]);
  return (
    <section className={s.notice}>
      <p>
        Permanent deletion is confirmed. You can leave this page; background
        cleanup and daily retries will continue removing stored files.
      </p>
      <p role="status" style={{ margin: "12px 0" }}>
        {message}
      </p>
      <button
        className={`${s.button} ${s.danger}`}
        disabled={busy}
        onClick={() => setRetry((value) => value + 1)}
      >
        {busy ? "Deleting files…" : "Check cleanup progress"}
      </button>
    </section>
  );
}
