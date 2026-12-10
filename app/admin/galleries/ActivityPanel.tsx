"use client";
import { useCallback, useEffect, useState } from "react";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import { s, type Toast } from "./ui";
interface ActivityData {
  events: { id: string; event: string; created_at: string }[];
  summary: {
    visits: number;
    first_visit: string | null;
    latest_visit: string | null;
    invitation_visits: number;
    verified_visits: number;
    favorite_additions: number;
    submissions: number;
    download_requests: number;
  };
  next: number | null;
}
export default function ActivityPanel({
  id,
  showToast,
}: {
  id: string;
  showToast: Toast;
}) {
  const [data, setData] = useState<ActivityData>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    async (offset = 0) => {
      setBusy(true);
      try {
        const result = await galleryApi<ActivityData>(
          `/api/admin/galleries/${id}/activity?offset=${offset}`,
        );
        setData((old) => ({
          ...result,
          events: offset
            ? [...(old?.events ?? []), ...result.events]
            : result.events,
        }));
      } catch (e) {
        showToast(errorMessage(e), false);
      } finally {
        setBusy(false);
      }
    },
    [id, showToast],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section>
      <div className={s.top}>
        <h2>Gallery activity</h2>
        <button
          className={s.button}
          disabled={busy}
          onClick={() => void load()}
        >
          Refresh
        </button>
      </div>
      <p className={s.muted}>
        Visits are counted once per browser in a 30-minute window. An invitation
        visit does not verify the visitor’s identity. Download requests do not
        confirm a completed download.
      </p>
      {data && (
        <>
          <div className={s.metrics}>
            {[
              ["Visits", data.summary.visits],
              ["Favorite additions", data.summary.favorite_additions],
              ["Submitted lists", data.summary.submissions],
              ["Download requests", data.summary.download_requests],
            ].map(([label, value]) => (
              <div className={s.metric} key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p className={s.small}>
            First visit:{" "}
            {data.summary.first_visit
              ? new Date(data.summary.first_visit).toLocaleString()
              : "Not yet"}{" "}
            · Latest:{" "}
            {data.summary.latest_visit
              ? new Date(data.summary.latest_visit).toLocaleString()
              : "Not yet"}
          </p>
          <p className={s.small}>
            {data.summary.invitation_visits} invitation visits ·{" "}
            {data.summary.verified_visits} verified visits
          </p>
          <ol style={{ marginTop: 24 }}>
            {data.events.map((event) => (
              <li
                key={event.id}
                style={{
                  padding: "14px 0",
                  borderBottom: "1px solid var(--g-border)",
                }}
              >
                <span>{event.event.replaceAll("_", " ")}</span>
                <time
                  className={s.muted}
                  style={{ display: "block", fontSize: 12 }}
                >
                  {new Date(event.created_at).toLocaleString()}
                </time>
              </li>
            ))}
          </ol>
          {!data.events.length && <p className={s.empty}>No activity yet.</p>}
          {data.next !== null && (
            <button
              className={s.button}
              disabled={busy}
              onClick={() => void load(data.next!)}
            >
              Load earlier activity
            </button>
          )}
        </>
      )}
      {busy && <p role="status">Loading activity…</p>}
    </section>
  );
}
