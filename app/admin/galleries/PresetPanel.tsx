"use client";
import { useEffect, useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import type { GalleryPreset } from "@/lib/galleries/presetCatalog";
import {
  materializePreset,
  settingsFromGallery,
} from "@/lib/galleries/presetSettings";
import {
  EXPIRATION_OPTIONS,
  type ExpirationPolicy,
} from "@/lib/galleries/expiration";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import { Field, Modal, s, type Toast } from "./ui";
export default function PresetPanel({
  gallery,
  onSave,
  showToast,
}: {
  gallery: AdminGallery;
  onSave: (gallery: AdminGallery) => void;
  showToast: Toast;
}) {
  const [presets, setPresets] = useState<GalleryPreset[]>([]);
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [expirationPolicy, setExpirationPolicy] =
    useState<ExpirationPolicy>("never");
  const [makeDefault, setDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"apply" | "delete" | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const preset = presets.find((row) => row.id === selected);
  async function refresh() {
    setPresets(
      (
        await galleryApi<{ presets: GalleryPreset[] }>(
          "/api/admin/galleries/presets",
        )
      ).presets,
    );
  }
  useEffect(() => {
    void refresh().catch((e) => showToast(errorMessage(e), false));
  }, [showToast]);
  async function action(kind: "apply" | "save" | "delete") {
    setBusy(true);
    try {
      if (kind === "apply" && preset) {
        const result = await galleryApi<{ gallery: AdminGallery }>(
          `/api/admin/galleries/${gallery.id}`,
          materializePreset(preset.settings),
          "PATCH",
        );
        onSave(result.gallery);
      } else if (kind === "delete" && preset) {
        await galleryApi(
          "/api/admin/galleries/presets",
          { id: preset.id, confirmation },
          "DELETE",
        );
        setSelected("");
      } else if (kind === "save") {
        await galleryApi("/api/admin/galleries/presets", {
          name,
          is_default: makeDefault,
          settings: settingsFromGallery(gallery, expirationPolicy),
        });
        setName("");
      }
      await refresh();
      setConfirm(null);
      showToast(
        kind === "apply"
          ? "Preset applied"
          : kind === "save"
            ? "Preset saved"
            : "Preset deleted",
      );
    } catch (e) {
      showToast(errorMessage(e), false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={s.notice}>
      <h2>Collection presets</h2>
      <p className={s.muted}>
        Presets include saved design, proofing, privacy, download settings, and
        a relative expiration period. Each period starts when the preset is
        applied. Client details, passwords, cover photos, and absolute dates
        stay out of saved presets.
      </p>
      <div className={s.actions} style={{ margin: "16px 0" }}>
        <select
          aria-label="Collection preset"
          className={s.input}
          style={{ flex: 1 }}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Choose a preset</option>
          {presets.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
              {row.is_default ? " · Default" : ""}
            </option>
          ))}
        </select>
        <button
          className={s.button}
          disabled={!preset || busy}
          onClick={() => setConfirm("apply")}
        >
          Apply preset
        </button>
        {preset && !preset.builtin && (
          <button
            className={s.button}
            disabled={busy}
            onClick={() => setConfirm("delete")}
          >
            Delete preset
          </button>
        )}
      </div>
      {gallery.privacy === "password" && (
        <p className={s.notice}>
          This password-protected gallery will save as client-only secure-link
          access. Password protection must be configured separately for each
          gallery.
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void action("save");
        }}
        className={s.actions}
      >
        <Field label="Save current settings as">
          <input
            required
            maxLength={100}
            className={s.input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Preset name"
          />
        </Field>
        <Field label="Saved preset expiration">
          <select
            aria-label="Saved preset expiration"
            className={s.input}
            value={expirationPolicy}
            onChange={(e) =>
              setExpirationPolicy(e.target.value as ExpirationPolicy)
            }
          >
            {EXPIRATION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={makeDefault}
            onChange={(e) => setDefault(e.target.checked)}
          />{" "}
          Default for new galleries
        </label>
        <button className={s.button} disabled={busy || !name.trim()}>
          Save preset
        </button>
      </form>
      {confirm && (
        <Modal
          title={
            confirm === "apply" ? "Apply this preset?" : "Delete this preset?"
          }
          close={() => setConfirm(null)}
        >
          <p className={s.muted}>
            {confirm === "apply"
              ? "This replaces this gallery’s saved design, proofing, privacy, download and expiration settings, and clears its proofing deadline. Expiration starts now. Changing privacy invalidates existing access; create a fresh secure link afterward. Existing photographs and client details are retained."
              : `Type ${preset?.name} to delete this saved preset. Existing galleries keep their settings.`}
          </p>
          {confirm === "apply" && preset && (
            <p className={s.notice}>
              Access:{" "}
              {preset.settings.privacy === "client_only"
                ? "Client only · secure link"
                : preset.settings.privacy === "unlisted"
                  ? "Anyone with the gallery link"
                  : "Public"}
              . Expiration:{" "}
              {
                EXPIRATION_OPTIONS.find(
                  (option) =>
                    option.value === preset.settings.expiration_policy,
                )?.label
              }
              .
            </p>
          )}
          {confirm === "delete" && (
            <input
              aria-label="Preset name confirmation"
              className={s.input}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            />
          )}
          <button
            className={`${s.button} ${s.primary}`}
            disabled={
              busy || (confirm === "delete" && confirmation !== preset?.name)
            }
            onClick={() => void action(confirm)}
          >
            Confirm
          </button>
        </Modal>
      )}
    </section>
  );
}
