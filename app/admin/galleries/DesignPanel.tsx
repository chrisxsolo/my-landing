"use client";
import { useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import { designSchema, type GalleryDesign } from "@/lib/galleries/settings";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import { Field, s, type Toast } from "./ui";
import PresetPanel from "./PresetPanel";
import DesignPreview from "./DesignPreview";
import styles from "./design.module.css";
const choices = {
  cover_style: [
    "Cover style",
    ["fullscreen", "editorial", "split", "minimal", "none"],
  ],
  title_align: ["Title alignment", ["left", "center", "right"]],
  typography: ["Typography", ["serif", "sans"]],
  text_tone: ["Cover text", ["light", "dark"]],
  cover_height: ["Cover height", ["full", "large", "medium"]],
  layout: ["Photo layout", ["masonry", "justified", "editorial", "uniform"]],
  spacing: ["Photo spacing", ["small", "medium", "large"]],
  thumbnail_size: ["Thumbnail size", ["small", "medium", "large"]],
  background: ["Background", ["white", "warm", "dark"]],
  navigation: ["Navigation", ["sticky", "static"]],
} as const;
export default function DesignPanel({
  gallery,
  onSave,
  showToast,
}: {
  gallery: AdminGallery;
  onSave: (gallery: AdminGallery) => void;
  showToast: Toast;
}) {
  const [design, setDesign] = useState(() =>
    designSchema.parse(gallery.design ?? {}),
  );
  const [busy, setBusy] = useState(false);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await galleryApi<{ gallery: AdminGallery }>(
        `/api/admin/galleries/${gallery.id}`,
        { design },
        "PATCH",
      );
      onSave(result.gallery);
      showToast("Gallery design saved");
    } catch (e) {
      showToast(errorMessage(e), false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <PresetPanel gallery={gallery} onSave={onSave} showToast={showToast} />
      <h2 className={s.heading} style={{ fontSize: 24, margin: "30px 0 14px" }}>
        Make it their own
      </h2>
      <p className={s.muted}>
        Your first available photograph becomes the cover automatically. Choose
        a different cover in Photos, then adjust the design and preview it here
        before saving.
      </p>
      <div className={styles.editor}>
        <form onSubmit={save}>
          <div className={styles.controls}>
            {Object.entries(choices).map(([key, [label, values]]) => (
              <Field label={label} key={key}>
                <select
                  className={s.input}
                  value={String(design[key as keyof GalleryDesign])}
                  onChange={(e) =>
                    setDesign((old) => ({ ...old, [key]: e.target.value }))
                  }
                >
                  {values.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </Field>
            ))}
            {(
              [
                ["focal_x", "Cover focal point · horizontal", 0, 100, 1],
                ["focal_y", "Cover focal point · vertical", 0, 100, 1],
                ["overlay_opacity", "Cover shade", 0, 0.8, 0.05],
                ["desktop_columns", "Desktop columns", 2, 6, 1],
                ["mobile_columns", "Mobile columns", 1, 2, 1],
              ] as const
            ).map(([key, label, min, max, step]) => (
              <Field label={`${label} · ${design[key]}`} key={key}>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={design[key]}
                  onChange={(e) =>
                    setDesign((old) => ({
                      ...old,
                      [key]: Number(e.target.value),
                    }))
                  }
                />
              </Field>
            ))}
          </div>
          <button
            className={`${s.button} ${s.primary}`}
            disabled={busy}
            style={{ marginTop: 24 }}
          >
            {busy ? "Saving…" : "Save design"}
          </button>
        </form>
        <DesignPreview slug={gallery.slug} design={design} />
      </div>
    </section>
  );
}
