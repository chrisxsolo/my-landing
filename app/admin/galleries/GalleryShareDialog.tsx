"use client";
import { useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import { errorMessage } from "@/lib/galleries/client/api";
import ShareEmailForm from "./ShareEmailForm";
import { Modal, s, type Toast } from "./ui";
export default function GalleryShareDialog({
  gallery,
  link,
  close,
  showToast,
  reload,
}: {
  gallery: AdminGallery;
  link: string;
  close: () => void;
  showToast: Toast;
  reload: () => Promise<void>;
}) {
  const [email, setEmail] = useState(false);
  const sharedLink =
    gallery.privacy === "password"
      ? new URL(`/gallery/${gallery.slug}`, link).href
      : link;
  async function copy() {
    try {
      await navigator.clipboard.writeText(sharedLink);
      showToast("Gallery link copied");
    } catch (cause) {
      showToast(
        `Select and copy the link below. ${errorMessage(cause)}`,
        false,
      );
    }
  }
  return (
    <Modal title="Share this gallery" close={close}>
      <p className={s.muted}>
        {gallery.privacy === "password"
          ? "Clients need the collection password to open this gallery. Share by email to include it with their invitation."
          : "This secure invitation is valid for 14 days. Share by email to send the gallery with password protection."}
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
      <div className={s.actions} style={{ marginTop: 16 }}>
        <button className={s.button} onClick={() => void copy()}>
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
      {email && (
        <ShareEmailForm
          gallery={gallery}
          showToast={showToast}
          reload={reload}
        />
      )}
    </Modal>
  );
}
