"use client";
import { useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import {
  proofingSchema,
  type ProofingSettings,
} from "@/lib/galleries/settings";
import { errorMessage, galleryApi } from "@/lib/galleries/client/api";
import { Field, s, type Toast } from "../ui";
export function ProofingSettingsPanel({
  gallery,
  onSave,
  showToast,
}: {
  gallery: AdminGallery;
  onSave: (updated: AdminGallery) => void;
  showToast: Toast;
}) {
  const [form, setForm] = useState(() =>
    proofingSchema.parse(gallery.proofing ?? {}),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const readonly =
    gallery.status === "archived" || gallery.status === "deleted";
  const field = <K extends keyof ProofingSettings>(
    key: K,
    value: ProofingSettings[K],
  ) => setForm((old) => ({ ...old, [key]: value }));
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = proofingSchema.safeParse(form);
      if (!result.success) throw new Error(result.error.issues[0].message);
      const value = await galleryApi<{ gallery: AdminGallery }>(
        `/api/admin/galleries/${gallery.id}`,
        { proofing: result.data },
        "PATCH",
      );
      setForm(proofingSchema.parse(value.gallery.proofing ?? {}));
      onSave(value.gallery);
      showToast("Proofing settings saved");
    } catch (cause) {
      setError(errorMessage(cause));
      showToast(errorMessage(cause), false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save}>
      <p className={s.eyebrow}>Client selections</p>
      <h2>Favorites & proofing</h2>
      <p className={s.notice}>
        Clients can keep named lists, add notes and submit their final
        selections. Download permissions are managed in gallery settings.
      </p>
      {readonly && (
        <p className={s.notice}>
          Restore this gallery to change proofing settings.
        </p>
      )}
      <fieldset disabled={busy || readonly} style={{ border: 0, padding: 0 }}>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={form.favorites_enabled}
            onChange={(e) =>
              setForm((old) => ({
                ...old,
                favorites_enabled: e.target.checked,
                enabled: e.target.checked ? old.enabled : false,
              }))
            }
          />
          Enable favorites
        </label>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={form.enabled}
            disabled={!form.favorites_enabled}
            onChange={(e) => field("enabled", e.target.checked)}
          />
          Accept proofing submissions
        </label>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={form.notes_enabled}
            onChange={(e) => field("notes_enabled", e.target.checked)}
          />
          Allow per-photo notes
        </label>
        <div className={s.form}>
          <Field label="Selection requirement">
            <select
              className={s.input}
              value={form.selection_mode}
              onChange={(e) =>
                setForm((old) => ({
                  ...old,
                  selection_mode: e.target
                    .value as ProofingSettings["selection_mode"],
                  selection_limit:
                    e.target.value === "unlimited"
                      ? null
                      : (old.selection_limit ?? 30),
                }))
              }
            >
              <option value="unlimited">Unlimited</option>
              <option value="maximum">Maximum number</option>
              <option value="exact">Exact number</option>
            </select>
          </Field>
          {form.selection_mode !== "unlimited" && (
            <Field label="Number of selections">
              <input
                type="number"
                min={1}
                max={10000}
                required
                className={s.input}
                value={form.selection_limit ?? ""}
                onChange={(e) =>
                  field(
                    "selection_limit",
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
              />
            </Field>
          )}
          <Field label="Selection deadline (your local time)">
            <input
              type="datetime-local"
              className={s.input}
              value={form.deadline ? localDate(form.deadline) : ""}
              onChange={(e) =>
                field(
                  "deadline",
                  e.target.value
                    ? new Date(e.target.value).toISOString()
                    : null,
                )
              }
            />
          </Field>
        </div>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={form.allow_changes_after_submission}
            onChange={(e) =>
              field("allow_changes_after_submission", e.target.checked)
            }
          />
          Allow changes after submission
        </label>
        <p className={s.notice}>
          Selection limits and deadlines apply when proofing submissions are
          enabled. Explicitly locked lists cannot be edited until reopened.
        </p>
        <button className={`${s.button} ${s.primary}`}>
          {busy ? "Saving…" : "Save proofing settings"}
        </button>
      </fieldset>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
    </form>
  );
}
function localDate(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export default ProofingSettingsPanel;
