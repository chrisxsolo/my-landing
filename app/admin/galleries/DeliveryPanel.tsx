"use client";
import { useCallback, useEffect, useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import type { DeliveryDraft } from "@/lib/galleries/delivery";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import { Field, Modal, s, type Toast } from "./ui";
interface Preview {
  html: string;
  text: string;
  stale: boolean;
  cover_included: boolean;
}
export default function DeliveryPanel({
  gallery,
  showToast,
}: {
  gallery: AdminGallery;
  showToast: Toast;
}) {
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<DeliveryDraft[]>([]);
  const [draft, setDraft] = useState<DeliveryDraft>();
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const url = `/api/admin/galleries/${gallery.id}/delivery`;
  const available = gallery.status === "published";
  const load = useCallback(
    async () =>
      setDrafts((await galleryApi<{ drafts: DeliveryDraft[] }>(url)).drafts),
    [url],
  );
  useEffect(() => {
    void load().catch((e) => showToast(errorMessage(e), false)).finally(() => setLoading(false));
  }, [load, showToast]);
  async function open(id: string) {
    setBusy(true);
    try {
      const result = await galleryApi<{
        draft: DeliveryDraft;
        preview: Preview;
      }>(`${url}/${id}`);
      setDraft(result.draft);
      setPreview(result.preview);
      setDirty(false);
    } catch (e) {
      showToast(errorMessage(e), false);
    } finally {
      setBusy(false);
    }
  }
  async function action(
    kind: "create_draft" | "save" | "refresh_link" | "gmail_draft",
  ) {
    setBusy(true);
    try {
      if (kind === "create_draft") {
        const result = await galleryApi<{ draft: DeliveryDraft }>(url, {
          action: kind,
        });
        await open(result.draft.id);
      } else if (draft) {
        const {
          recipient,
          subject,
          message,
          include_cover,
          include_signature,
        } = draft;
        await galleryApi(
          `${url}/${draft.id}`,
          kind === "save"
            ? {
                recipient,
                subject,
                message,
                include_cover,
                include_signature,
                expected_revision: draft.revision,
              }
            : {
                action: kind,
                expected_revision: draft.revision,
                ...(kind === "gmail_draft"
                  ? { confirmation: "CREATE DRAFT ONLY" }
                  : {}),
              },
          kind === "save" ? "PATCH" : "POST",
        );
        await open(draft.id);
      }
      await load();
      setConfirm(false);
      showToast(
        kind === "gmail_draft"
          ? "Gmail draft created. Nothing was sent."
          : "Delivery draft saved",
      );
    } catch (e) {
      showToast(errorMessage(e), false);
    } finally {
      setBusy(false);
    }
  }
  function edit(fields: Partial<DeliveryDraft>) {
    setDraft((old) => (old ? { ...old, ...fields } : old));
    setDirty(true);
  }
  const readOnly = !available || draft?.gmail_state !== "not_created";
  return (
    <section>
      <div className={s.top}>
        <h2>Delivery drafts</h2>
        <button
          className={`${s.button} ${s.primary}`}
          disabled={busy || !available}
          onClick={() => void action("create_draft")}
        >
          Prepare delivery draft
        </button>
      </div>
      <p className={s.muted}>
        Prepare and review a personal message. Creating a draft, publishing a
        gallery, or exporting an email does not send it or mark it delivered.
      </p>
      {!available && (
        <p className={s.notice}>
          Publish an available gallery to prepare a new delivery draft. Saved
          draft history remains below.
        </p>
      )}
      <div className={s.actions} style={{ margin: "24px 0" }}>
        {drafts.map((row) => (
          <button
            className={s.button}
            key={row.id}
            disabled={busy}
            aria-pressed={draft?.id === row.id}
            onClick={() => void open(row.id)}
          >
            {new Date(row.created_at).toLocaleString()} ·{" "}
            {row.gmail_state === "created"
              ? "Gmail draft"
              : row.gmail_state === "not_created"
                ? "Saved draft"
                : "Check Gmail"}
          </button>
        ))}
      </div>
      {loading ? <p role="status">Loading delivery drafts…</p> : !drafts.length && <p className={s.empty}>No delivery drafts yet.</p>}
      {draft && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action("save");
            }}
          >
            <fieldset disabled={busy || readOnly} className={s.form}>
              <Field label="Recipient">
                <input
                  required
                  type="email"
                  className={s.input}
                  value={draft.recipient}
                  onChange={(e) => edit({ recipient: e.target.value })}
                />
              </Field>
              <Field label="Subject">
                <input
                  required
                  maxLength={200}
                  className={s.input}
                  value={draft.subject}
                  onChange={(e) => edit({ subject: e.target.value })}
                />
              </Field>
              <Field label="Personal message" full>
                <textarea
                  required
                  rows={8}
                  maxLength={10000}
                  className={s.input}
                  value={draft.message}
                  onChange={(e) => edit({ message: e.target.value })}
                />
              </Field>
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={draft.include_cover}
                  onChange={(e) => edit({ include_cover: e.target.checked })}
                />{" "}
                Include cover photograph
              </label>
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={draft.include_signature}
                  onChange={(e) =>
                    edit({ include_signature: e.target.checked })
                  }
                />{" "}
                Include business signature
              </label>
              <button className={`${s.button} ${s.primary}`} disabled={!dirty}>
                Save changes & preview
              </button>
            </fieldset>
          </form>
          {dirty && (
            <p className={s.notice}>
              Save your changes to update the preview and export.
            </p>
          )}
          {preview?.stale && (
            <p role="alert" className={s.notice}>
              This invitation link has expired or access changed. Refresh the
              link before exporting.
            </p>
          )}
          {draft.gmail_state === "uncertain" ||
          draft.gmail_state === "creating" ? (
            <p role="alert" className={s.notice}>
              Check Gmail Drafts before creating another copy. The previous
              request may have completed.
            </p>
          ) : null}
          <div className={s.actions} style={{ margin: "24px 0" }}>
            <button
              className={s.button}
              disabled={busy || dirty || readOnly}
              onClick={() => void action("refresh_link")}
            >
              Refresh invitation link
            </button>
            {available && !dirty && !preview?.stale && (
              <a className={s.button} href={`${url}/${draft.id}?format=eml`}>
                Export email (.eml)
              </a>
            )}
            <button
              className={s.button}
              disabled={busy || dirty || readOnly || preview?.stale}
              onClick={() => setConfirm(true)}
            >
              Create Gmail draft
            </button>
            {draft.gmail_state === "created" && (
              <a
                className={s.button}
                href="https://mail.google.com/mail/u/0/#drafts"
                target="_blank"
                rel="noreferrer"
              >
                Open Gmail Drafts ↗
              </a>
            )}
          </div>
          {preview && (
            <>
              <p className={s.small}>
                Saved draft preview ·{" "}
                {preview.cover_included
                  ? "Cover included"
                  : "No cover included"}
                . Gmail uses your connected signature when available.
              </p>
              <iframe
                title="Delivery email preview"
                sandbox=""
                srcDoc={preview.html}
                style={{
                  width: "100%",
                  height: 650,
                  border: "1px solid var(--g-border)",
                  marginTop: 12,
                }}
              />
            </>
          )}
        </>
      )}
      {confirm && (
        <Modal title="Create a Gmail draft?" close={() => setConfirm(false)}>
          <p>
            This creates one draft in your connected Gmail account, addressed to{" "}
            {draft?.recipient}. You’ll review and send it yourself in Gmail.
          </p>
          <button
            className={`${s.button} ${s.primary}`}
            disabled={busy}
            onClick={() => void action("gmail_draft")}
          >
            Create draft only
          </button>
        </Modal>
      )}
    </section>
  );
}
