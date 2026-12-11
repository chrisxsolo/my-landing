"use client";
import { useEffect, useRef, useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import details from "./details.module.css";
import { Field, s, type Toast } from "./ui";
import ProofingSettingsPanel from "./proofing/ProofingSettingsPanel";
import { proofingSchema } from "@/lib/galleries/settings";
import ExpirationField from "./ExpirationField";
import type { GalleryOptions } from "./NewGallery";
export default function GallerySettings({
  gallery,
  onSave,
  showToast,
}: {
  gallery: AdminGallery;
  onSave: (gallery: AdminGallery) => void;
  showToast: Toast;
}) {
  const [form, setForm] = useState(gallery);
  const baseline = useRef(gallery);
  const [proofing, setProofing] = useState(() =>
    proofingSchema.parse(gallery.proofing ?? {}),
  );
  const [categories, setCategories] = useState<GalleryOptions["categories"]>(
    [],
  );
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [clearPin, setClearPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    galleryApi<GalleryOptions>("/api/admin/galleries/options")
      .then((value) => setCategories(value.categories))
      .catch((e) => {
        setError(errorMessage(e));
      });
  }, []);
  const field = (key: keyof AdminGallery, value: unknown) =>
    setForm((old) => ({ ...old, [key]: value }));
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const keys = [
        "title",
        "slug",
        "client_name",
        "client_email",
        "session_date",
        "location",
        "category",
        "welcome_message",
        "privacy",
        "expires_at",
        "downloads_enabled",
        "individual_downloads",
        "gallery_downloads",
        "original_downloads",
        "web_downloads",
        "require_download_email",
      ] as const;
      const values = Object.fromEntries(
        keys
          .filter((key) => form[key] !== baseline.current[key])
          .map((key) => [key, form[key]]),
      );
      const proofingValue = proofingSchema.parse(proofing);
      const result = await galleryApi<{ gallery: AdminGallery }>(
        `/api/admin/galleries/${gallery.id}`,
        {
          ...values,
          ...(JSON.stringify(proofingValue) !==
          JSON.stringify(proofingSchema.parse(baseline.current.proofing ?? {}))
            ? { proofing: proofingValue }
            : {}),
          ...(password ? { password } : {}),
          ...(pin ? { download_pin: pin } : {}),
          clear_password: clearPassword,
          clear_download_pin: clearPin,
        },
        "PATCH",
      );
      baseline.current = result.gallery;
      onSave(result.gallery);
      setProofing(proofingSchema.parse(result.gallery.proofing ?? {}));
      setForm(result.gallery);
      setPassword("");
      setPin("");
      setClearPassword(false);
      setClearPin(false);
      showToast("Gallery settings saved");
    } catch (e) {
      setError(errorMessage(e));
      showToast(errorMessage(e), false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className={details.settings}>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <section>
          <p className={s.eyebrow}>The details</p>
          <h2>Gallery & client</h2>
          <div className={s.form}>
            <Field label="Gallery title">
              <input
                required
                maxLength={160}
                className={s.input}
                value={form.title}
                onChange={(e) => field("title", e.target.value)}
              />
            </Field>
            <Field label="Gallery address">
              <input
                required
                minLength={3}
                maxLength={100}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                className={s.input}
                value={form.slug}
                onChange={(e) => field("slug", e.target.value)}
              />
            </Field>
            <Field label="Client name">
              <input
                disabled={gallery.is_practice}
                className={s.input}
                value={form.client_name}
                onChange={(e) => field("client_name", e.target.value)}
              />
            </Field>
            <Field label="Client email">
              <input
                disabled={gallery.is_practice}
                type="email"
                className={s.input}
                value={form.client_email}
                onChange={(e) => field("client_email", e.target.value)}
              />
            </Field>
            <Field label="Session date">
              <input
                type="date"
                className={s.input}
                value={form.session_date ?? ""}
                onChange={(e) => field("session_date", e.target.value || null)}
              />
            </Field>
            <Field label="Location">
              <input
                className={s.input}
                value={form.location}
                onChange={(e) => field("location", e.target.value)}
              />
            </Field>
            <Field label="Category">
              <select
                className={s.input}
                value={form.category}
                onChange={(e) => field("category", e.target.value)}
              >
                <option value="">Uncategorized</option>
                {categories.map((row) => (
                  <option key={row.slug} value={row.slug}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Welcome message" full>
              <textarea
                className={s.input}
                rows={4}
                maxLength={3000}
                value={form.welcome_message}
                onChange={(e) => field("welcome_message", e.target.value)}
              />
            </Field>
          </div>
        </section>
        <section>
          <p className={s.eyebrow}>Privacy</p>
          <h2>Access & availability</h2>
          <div className={s.form}>
            <Field label="Who can view">
              <select
                className={s.input}
                value={form.privacy}
                onChange={(e) => field("privacy", e.target.value)}
              >
                <option value="client_only">Client only · secure link</option>
                <option value="password">Password protected</option>
                <option value="unlisted">Anyone with the gallery link</option>
                <option value="public">Public</option>
              </select>
            </Field>
            <ExpirationField
              value={form.expires_at}
              onChange={(value) => field("expires_at", value)}
            />
            <Field
              label={
                gallery.has_password
                  ? "Replace gallery password"
                  : "Gallery password"
              }
            >
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                className={s.input}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </Field>
            {gallery.has_password && (
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={clearPassword}
                  onChange={(e) => setClearPassword(e.target.checked)}
                />
                Remove password
              </label>
            )}
          </div>
          <p className={s.notice}>
            Changing access settings invalidates existing access. Create a new
            secure share link after saving.
          </p>
        </section>
        <section>
          <p className={s.eyebrow}>Delivery preferences</p>
          <h2>Downloads</h2>
          {(
            [
              ["downloads_enabled", "Allow downloads"],
              ["individual_downloads", "Individual photo downloads"],
              ["gallery_downloads", "Gallery and set downloads"],
              ["original_downloads", "Original resolution"],
              ["web_downloads", "Web-size JPEGs"],
              [
                "require_download_email",
                "Require an email address for downloads",
              ],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className={s.check}>
              <input
                type="checkbox"
                checked={form[key]}
                onChange={(e) => field(key, e.target.checked)}
              />
              {label}
            </label>
          ))}
          <div className={s.form}>
            <Field
              label={
                gallery.has_download_pin
                  ? "Replace download PIN"
                  : "Download PIN (optional)"
              }
            >
              <input
                type="password"
                autoComplete="new-password"
                minLength={4}
                className={s.input}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="At least 4 characters"
              />
            </Field>
            {gallery.has_download_pin && (
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={clearPin}
                  onChange={(e) => setClearPin(e.target.checked)}
                />
                Remove download PIN
              </label>
            )}
          </div>
        </section>
        <ProofingSettingsPanel
          form={proofing}
          setForm={setProofing}
          disabled={busy}
        />
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <button
          className={`${s.button} ${s.primary}`}
          style={{ marginTop: 24 }}
          disabled={busy}
        >
          {busy ? "Saving…" : "Save all gallery settings"}
        </button>
      </fieldset>
    </form>
  );
}
