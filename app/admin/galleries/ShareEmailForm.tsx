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
  onPassword,
}: {
  gallery: AdminGallery;
  showToast: Toast;
  reload: () => Promise<void>;
  onPassword: (password: string) => void;
}) {
  const [subject, setSubject] = useState(
    `Your photographs are ready — ${gallery.title}`,
  );
  const [message, setMessage] = useState(
    `Hi ${gallery.client_name.split(" ")[0] || "there"},\n\nYour gallery is ready! Thank you for letting me be part of your session. Take your time, explore your photographs, and enjoy these moments.\n\nI hope you love them!\nChris`,
  );
  const [preview, setPreview] = useState<Preview>();
  const [showPreview, setShowPreview] = useState(false);
  const [busy, setBusy] = useState<"preview" | "send" | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  async function action(kind: "preview" | "send") {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(kind);
    setError("");
    try {
      const prepared =
        preview ??
        (await galleryApi<Preview>(
          `/api/admin/galleries/${gallery.id}/share-email`,
          { action: "preview", subject, message },
        ));
      // Retain this ID on errors so retry checks the same send, never a new email.
      setPreview(prepared);
      if (kind === "preview") {
        setShowPreview(true);
        return;
      }
      await galleryApi(`/api/admin/galleries/${gallery.id}/share-email`, {
        action: "send",
        email_id: prepared.id,
      });
      setSent(true);
      onPassword(prepared.password);
      showToast(`Gallery emailed to ${prepared.recipient}`);
      await reload();
    } catch (cause) {
      setError(errorMessage(cause));
      showToast(errorMessage(cause), false);
    } finally {
      setBusy(null);
      inFlight.current = false;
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
      <p className={s.muted} style={{ margin: "10px 0 18px", lineHeight: 1.7 }}>
        A personal invitation with the gallery cover, secure link, and
        collection password.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void action("send");
        }}
      >
        <fieldset
          disabled={!!busy || sent}
          style={{ display: "grid", gap: 16 }}
        >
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
                setShowPreview(false);
              }}
            />
          </Field>
          <Field label="Personal message">
            <textarea
              className={s.input}
              required
              rows={5}
              maxLength={10000}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setPreview(undefined);
                setShowPreview(false);
              }}
            />
          </Field>
          {!sent && (
            <div className={s.actions} style={{ gap: 12 }}>
              <button className={`${s.button} ${s.primary}`} type="submit">
                {busy === "send" ? "Sending…" : "Send gallery email"}
              </button>
              <button
                className={s.button}
                type="button"
                onClick={() => void action("preview")}
              >
                {busy === "preview" ? "Preparing…" : "Preview email"}
              </button>
            </div>
          )}
        </fieldset>
      </form>
      {error && (
        <p role="alert" className={s.error} style={{ marginTop: 16 }}>
          {error}
        </p>
      )}
      {sent && (
        <p role="status" className={s.notice} style={{ marginTop: 16 }}>
          Gallery emailed to {preview?.recipient}. The collection password is
          included.
        </p>
      )}
      {showPreview && preview && (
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
      )}
    </section>
  );
}
