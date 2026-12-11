"use client";
import Link from "next/link";
import s from "./gallery.module.css";
export type GateState = "loading" | "access" | "unavailable" | "error";
export default function GalleryGate({
  gate,
  password,
  setPassword,
  error,
  busy,
  unlock,
  retry,
}: {
  gate: GateState;
  password: string;
  setPassword: (value: string) => void;
  error: string;
  busy: boolean;
  unlock: (event: React.FormEvent) => Promise<void>;
  retry: () => Promise<void>;
}) {
  return (
    <div className={s.gate}>
      <div className={s.gateCard}>
        <p className={s.brand}>SoloXSnaps</p>
        {gate === "loading" ? (
          <p role="status">Opening your gallery…</p>
        ) : (
          <>
            <h1>
              {gate === "unavailable"
                ? "Gallery unavailable"
                : gate === "access"
                  ? "Your photographs await"
                  : "A little interruption"}
            </h1>
            <p>
              {gate === "unavailable"
                ? "This gallery may have expired or is no longer available."
                : gate === "access"
                  ? "Open the secure invitation from your photographer, or enter your gallery password below."
                  : "We couldn’t open this gallery. Check your connection and try again."}
            </p>
            {gate === "unavailable" && (
              <Link className={s.sessionLink} href="/contact">Contact your photographer <span aria-hidden="true">↗</span></Link>
            )}
            {gate === "access" ? (
              <form onSubmit={unlock}>
                <label className={s.field}>
                  Gallery password
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    className={s.input}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                {error && !error.toLowerCase().includes("access required") && (
                  <div className={s.error} role="alert">
                    {error}
                  </div>
                )}
                <button className={s.button} disabled={busy}>
                  {busy ? "Opening…" : "Enter gallery"}
                </button>
              </form>
            ) : (
              gate === "error" && (
                <>
                  <p role="alert" className={s.error}>
                    {error}
                  </p>
                  <button
                    className={s.button}
                    disabled={busy}
                    onClick={() => void retry()}
                  >
                    Try again
                  </button>
                </>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}
