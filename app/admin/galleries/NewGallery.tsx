"use client";
import { pacificDay } from "@/lib/pacific";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ClientSessionContactOption } from "@/lib/clientSessionContacts";
import { galleryApi, errorMessage, slugify } from "@/lib/galleries/client/api";
import { Modal, Field, s, type Toast } from "./ui";
export interface GalleryOptions {
  presets?: import("@/lib/galleries/presetCatalog").GalleryPreset[];
  clients: ClientSessionContactOption[];
  bookings: {
    id: string;
    client_name: string;
    client_email: string;
    session_date: string | null;
    location: string | null;
    session_type: string | null;
  }[];
  inquiries: {
    id: number;
    name: string;
    email: string;
    session_date: string | null;
    location: string | null;
    school: string | null;
    session_type: string | null;
  }[];
  categories: { slug: string; name: string }[];
  truncated: boolean;
}
export default function NewGallery({
  close,
  showToast,
}: {
  close: () => void;
  showToast: Toast;
}) {
  const router = useRouter();
  const [options, setOptions] = useState<GalleryOptions>();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState("");
  const [form, setForm] = useState({
    preset_id: "",
    title: "",
    slug: "",
    client_name: "",
    client_email: "",
    session_date: "",
    location: "",
    category: "",
    welcome_message: "",
    privacy: "client_only",
    password: "",
    is_practice: false,
    client_session_id: null as string | null,
    inquiry_id: null as number | null,
  });
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      galleryApi<GalleryOptions>(
        `/api/admin/galleries/options?q=${encodeURIComponent(search)}`,
        undefined,
        "GET",
        controller.signal,
      )
        .then(setOptions)
        .catch((e) => {
          if (!controller.signal.aborted) setError(errorMessage(e));
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search]);
  const field = (key: keyof typeof form, value: string | boolean) =>
    setForm((old) => ({ ...old, [key]: value }));
  function choose(value: string) {
    setSource(value);
    if (!value) {
      setForm((old) => ({ ...old, client_session_id: null, inquiry_id: null }));
      return;
    }
    const [kind, id] = value.split(":");
    const booking = options?.bookings.find(
      (row) => kind === "session" && row.id === id,
    );
    const lead = options?.inquiries.find(
      (row) => kind === "inquiry" && String(row.id) === id,
    );
    const contact = options?.clients.find(
      (row) => kind === "client" && row.email === id,
    );
    setForm((old) => ({
      ...old,
      client_name: booking?.client_name ?? lead?.name ?? contact?.name ?? "",
      client_email:
        booking?.client_email ?? lead?.email ?? contact?.email ?? "",
      session_date: pacificDay(
        booking?.session_date ??
        lead?.session_date ??
        contact?.sessionDate ??
        ""
      ),
      location:
        booking?.location ??
        lead?.location ??
        lead?.school ??
        contact?.location ??
        "",
      client_session_id: booking?.id ?? null,
      inquiry_id: lead?.id ?? null,
    }));
  }
  const activePreset =
    form.preset_id === "none"
      ? undefined
      : options?.presets?.find((preset) =>
          form.preset_id ? preset.id === form.preset_id : preset.is_default,
        );
  const effectivePrivacy = activePreset?.settings.privacy ?? form.privacy;
  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { password, ...fields } = form;
      const result = await galleryApi<{ gallery: { id: string } }>(
        "/api/admin/galleries",
        {
          ...fields,
          preset_id: form.preset_id || undefined,
          session_date: form.session_date || null,
          ...(effectivePrivacy === "password" && password ? { password } : {}),
        },
      );
      showToast("Draft gallery created");
      router.push(`/admin/galleries/${result.gallery.id}`);
    } catch (e) {
      setError(errorMessage(e));
      showToast(errorMessage(e), false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Create a gallery" close={close}>
      <p className={s.muted} style={{ marginBottom: 24 }}>
        A new home for their photographs. Your gallery starts as a draft.
      </p>
      <form onSubmit={create}>
        <div className={s.form}>
          <Field label="Collection preset" full>
            <select
              className={s.input}
              value={form.preset_id}
              onChange={(e) => field("preset_id", e.target.value)}
            >
              <option value="">Use default preset</option>
              <option value="none">No preset</option>
              {options?.presets?.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gallery title" full>
            <input
              required
              autoFocus
              maxLength={160}
              className={s.input}
              value={form.title}
              placeholder="e.g. Maya · Graduation"
              onChange={(e) =>
                setForm((old) => ({
                  ...old,
                  title: e.target.value,
                  slug: slugify(e.target.value),
                }))
              }
            />
          </Field>
          <Field label="Gallery address" full>
            <div className={s.actions}>
              <span className={s.muted}>/gallery/</span>
              <input
                required
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                minLength={3}
                maxLength={100}
                className={s.input}
                style={{ flex: 1 }}
                value={form.slug}
                onChange={(e) => field("slug", e.target.value)}
              />
            </div>
          </Field>
          <label className={`${s.check} ${s.full}`}>
            <input
              type="checkbox"
              checked={form.is_practice}
              onChange={(e) =>
                setForm((old) => ({
                  ...old,
                  is_practice: e.target.checked,
                  client_session_id: null,
                  inquiry_id: null,
                }))
              }
            />{" "}
            Practice gallery · use the designated practice client
          </label>
          {!form.is_practice && (
            <>
              <Field label="Find an existing client or booking" full>
                <input
                  className={s.input}
                  placeholder="Search name or email"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  className={s.input}
                  value={source}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">Standalone gallery</option>
                  <optgroup label="Clients">
                    {options?.clients.map((row) => (
                      <option key={row.email} value={`client:${row.email}`}>
                        {row.name} · {row.email}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Sessions">
                    {options?.bookings.map((row) => (
                      <option key={row.id} value={`session:${row.id}`}>
                        {row.client_name} · {row.session_date || "No date"}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Inquiries">
                    {options?.inquiries.map((row) => (
                      <option key={row.id} value={`inquiry:${row.id}`}>
                        {row.name} · {row.session_type}
                      </option>
                    ))}
                  </optgroup>
                </select>
                {options?.truncated && (
                  <span className={s.muted}>
                    Search to narrow the available bookings.
                  </span>
                )}
              </Field>
              <Field label="Client name">
                <input
                  className={s.input}
                  value={form.client_name}
                  onChange={(e) => field("client_name", e.target.value)}
                />
              </Field>
              <Field label="Client email">
                <input
                  type="email"
                  className={s.input}
                  value={form.client_email}
                  onChange={(e) => field("client_email", e.target.value)}
                />
              </Field>
            </>
          )}
          <Field label="Session date">
            <input
              type="date"
              className={s.input}
              value={form.session_date}
              onChange={(e) => field("session_date", e.target.value)}
            />
          </Field>
          <Field label="Category">
            <select
              className={s.input}
              value={form.category}
              onChange={(e) => field("category", e.target.value)}
            >
              <option value="">Uncategorized</option>
              {options?.categories.map((row) => (
                <option key={row.slug} value={row.slug}>
                  {row.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Location" full>
            <input
              className={s.input}
              value={form.location}
              onChange={(e) => field("location", e.target.value)}
            />
          </Field>
          <Field label="Who can view" full>
            <select
              className={s.input}
              value={effectivePrivacy}
              disabled={!!activePreset}
              onChange={(e) => field("privacy", e.target.value)}
            >
              <option value="client_only">
                Client only · secure invitation link
              </option>
              <option value="password">Anyone with the password</option>
              <option value="unlisted">Anyone with the gallery link</option>
              <option value="public">Public</option>
            </select>
            {activePreset && (
              <span className={s.muted}>
                Access comes from {activePreset.name}. Choose No preset for
                custom access, or change it in gallery settings after creating.
              </span>
            )}
          </Field>
          {effectivePrivacy === "password" && (
            <Field label="Gallery password · at least 8 characters" full>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                className={s.input}
                value={form.password}
                onChange={(e) => field("password", e.target.value)}
              />
            </Field>
          )}
          <Field label="Welcome message" full>
            <textarea
              rows={3}
              className={s.input}
              value={form.welcome_message}
              onChange={(e) => field("welcome_message", e.target.value)}
            />
          </Field>
        </div>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <p className={s.notice}>
          No emails or client notifications are sent when you create a gallery.
        </p>
        <div className={s.actions} style={{ justifyContent: "flex-end" }}>
          <button type="button" className={s.button} onClick={close}>
            Cancel
          </button>
          <button disabled={busy} className={`${s.button} ${s.primary}`}>
            {busy ? "Creating…" : "Create gallery"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
