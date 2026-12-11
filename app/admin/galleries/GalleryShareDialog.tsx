"use client";
import { useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import { errorMessage, galleryApi } from "@/lib/galleries/client/api";
import ShareEmailForm from "./ShareEmailForm";
import { Modal, s, type Toast } from "./ui";
export default function GalleryShareDialog({
  gallery,
  link,
  password: initialPassword,
  close,
  showToast,
  reload,
}: {
  gallery: AdminGallery;
  link: string;
  password: string | null;
  close: () => void;
  showToast: Toast;
  reload: () => Promise<void>;
}) {
  const [email, setEmail] = useState(false);
  const [password, setPassword] = useState(initialPassword);
  const [busy, setBusy] = useState(false);
  const sharedLink = new URL(`/gallery/${gallery.slug}`, link).href;
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copied`);
    } catch (cause) {
      showToast(
        `Select and copy the ${label.toLowerCase()} below. ${errorMessage(cause)}`,
        false,
      );
    }
  }
  async function replacePassword() {
    setBusy(true);
    try {
      const result = await galleryApi<{ password: string }>(
        `/api/admin/galleries/${gallery.id}`,
        { action: "share", replace_password: true },
      );
      setPassword(result.password);
      setEmail(false);
      await reload();
      showToast("New collection password ready");
    } catch (cause) {
      showToast(errorMessage(cause), false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Share this gallery" close={close}>
      <p className={s.muted} style={{ lineHeight: 1.7 }}>
        Share the link and collection password together so your client can open
        their photographs.
      </p>
      <label className={s.field} style={{ marginTop: 20 }}>
        Secure gallery link
        <input
          readOnly
          className={s.input}
          value={sharedLink}
          onFocus={(e) => e.target.select()}
        />
      </label>
      <div className={s.actions} style={{ marginTop: 12, gap: 12 }}>
        <button
          className={s.button}
          onClick={() => void copy(sharedLink, "Gallery link")}
        >
          Copy secure link
        </button>
        <button
          className={`${s.button} ${s.primary}`}
          aria-expanded={email}
          onClick={() => setEmail(!email)}
        >
          Share by email
        </button>
      </div>
      {password ? (
        <div style={{ marginTop: 22 }}>
          <label className={s.field}>
            Collection password
            <input
              readOnly
              className={s.input}
              value={password}
              style={{ letterSpacing: "0.12em", fontFamily: "monospace" }}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className={s.actions} style={{ marginTop: 12, gap: 12 }}>
            <button
              className={s.button}
              onClick={() => void copy(password, "Collection password")}
            >
              Copy password
            </button>
            <button
              className={s.button}
              onClick={() =>
                void copy(
                  `${sharedLink}\nCollection password: ${password}`,
                  "Link and password",
                )
              }
            >
              Copy link & password
            </button>
          </div>
        </div>
      ) : (
        <div className={s.notice} style={{ marginTop: 20 }}>
          <p style={{ marginBottom: 12 }}>
            This gallery has an older password that can’t be revealed. Generate
            a new one to copy here; the previous password will stop working.
          </p>
          <button
            className={s.button}
            disabled={busy}
            onClick={() => void replacePassword()}
          >
            {busy ? "Generating…" : "Generate new collection password"}
          </button>
        </div>
      )}
      {email && (
        <ShareEmailForm
          gallery={gallery}
          showToast={showToast}
          reload={reload}
          onPassword={setPassword}
        />
      )}
    </Modal>
  );
}
