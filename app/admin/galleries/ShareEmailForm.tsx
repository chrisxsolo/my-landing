"use client";
import { useRef, useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import { errorMessage, galleryApi } from "@/lib/galleries/client/api";
import { Field, s, type Toast } from "./ui";
interface Preview {
  id: string;
  recipient: string;
  password: string;
  html: string;
  replaces_password: boolean;
}
export default function ShareEmailForm({
  gallery,
  showToast,
  reload,
}: {
  gallery: AdminGallery;
  showToast: Toast;
  reload: () => Promise<void>;
}) {
  const [subject, setSubject] = useState(
    `Your photographs are ready — ${gallery.title}`,
  );
  const [message, setMessage] = useState(
    `Hi ${gallery.client_name.split(" ")[0] || "there"},\n\nYour gallery is ready! Thank you for letting me be part of your session. Take your time, explore your photographs, and enjoy these moments.\n\nI hope you love them!\nChris`,
  );
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  async function action(kind: "preview" | "send") {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await galleryApi<Preview>(
        `/api/admin/galleries/${gallery.id}/share-email`,
        kind === "preview"
          ? { action: kind, subject, message }
          : { action: kind, email_id: preview?.id },
      );
      if (kind === "preview") {
        setPreview(result);
        setSent(false);
      } else {
        setSent(true);
        showToast(`Gallery emailed to ${preview?.recipient}`);
        await reload();
      }
    } catch (cause) {
      setError(errorMessage(cause));
      showToast(errorMessage(cause), false);
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }
  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(preview!.password);
      showToast("Collection password copied");
    } catch (cause) {
      showToast(
        `Select and copy the password below. ${errorMessage(cause)}`,
        false,
      );
    }
  }
  if (!gallery.client_email)
    return (
      <p className={s.notice}>
        Add the client’s email in gallery Settings, then return here to share.
      </p>
    );
  return (
    <section
      style={{
        marginTop: 24,
        borderTop: "1px solid var(--g-border)",
        paddingTop: 24,
      }}
      aria-label="Share by email"
    >
      <h3>Share by email</h3>
      <p className={s.muted} style={{ margin: "10px 0 18px" }}>
        Send a personal gallery invitation with a cover photograph and a
        10-character collection password.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void action("preview");
        }}
      >
        <fieldset disabled={busy || sent} style={{ display: "grid", gap: 16 }}>
          <Field label="To">
            <input
              className={s.input}
              readOnly
              type="email"
              value={gallery.client_email}
            />
          </Field>
          <Field label="Email subject">
            <input
              className={s.input}
              required
              maxLength={200}
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setPreview(undefined);
              }}
            />
          </Field>
          <Field label="Personal message">
            <textarea
              className={s.input}
              required
              rows={6}
              maxLength={10000}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setPreview(undefined);
              }}
            />
          </Field>
          {!sent && (
            <button className={s.button} disabled={busy}>
              {busy ? "Preparing…" : "Preview email"}
            </button>
          )}
        </fieldset>
      </form>
      {error && (
        <p role="alert" className={s.error} style={{ marginTop: 16 }}>
          {error}
        </p>
      )}
      {preview && (
        <>
          <label className={s.field} style={{ marginTop: 20 }}>
            Collection password
            <input
              readOnly
              className={s.input}
              value={preview.password}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <button
            type="button"
            className={s.button}
            style={{ marginTop: 10 }}
            onClick={() => void copyPassword()}
          >
            Copy password
          </button>
          {!sent && (
            <p className={s.notice} style={{ marginTop: 16 }}>
              {preview.replaces_password
                ? "Sending replaces the current gallery password with the one shown here."
                : "This password will be included in the email and required to open the gallery."}
              {gallery.privacy !== "password" &&
                " Sending turns on password protection and invalidates earlier access links."}
            </p>
          )}
          <iframe
            title="Gallery sharing email preview"
            sandbox=""
            srcDoc={preview.html}
            style={{
              width: "100%",
              height: 660,
              marginTop: 18,
              border: "1px solid var(--g-border)",
            }}
          />
          {sent ? (
            <p role="status" className={s.notice}>
              Gallery emailed to {preview.recipient}. The collection password is
              included.
            </p>
          ) : (
            <button
              type="button"
              className={`${s.button} ${s.primary}`}
              style={{ marginTop: 18 }}
              disabled={busy}
              onClick={() => void action("send")}
            >
              {busy ? "Sending…" : "Send gallery email"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
