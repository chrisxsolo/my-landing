import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expirationFromPolicy } from "@/lib/galleries/expiration";
import { BUILTIN_PRESETS } from "@/lib/galleries/presetCatalog";
import {
  materializePreset,
  settingsFromGallery,
} from "@/lib/galleries/presetSettings";
import { presetSettingsSchema } from "@/lib/galleries/settings";
import {
  listPresets,
  presetInput,
  resolvePreset,
  savePreset,
} from "@/lib/galleries/presets";
import { galleryUpdate } from "@/lib/galleries/updateSchema";
import type { AdminGallery } from "@/lib/galleries/types";

const settings = BUILTIN_PRESETS[0].settings;
afterEach(() => vi.useRealTimers());

describe("relative expiration", () => {
  it("keeps new galleries available indefinitely by default", () => {
    expect(expirationFromPolicy("never")).toBeNull();
    expect(
      BUILTIN_PRESETS.every((p) => p.settings.expiration_policy === "never"),
    ).toBe(true);
  });
  it.each([
    ["30d", "2026-01-31T12:30:00.000Z", "2026-03-02T12:30:00.000Z"],
    ["90d", "2026-01-31T12:30:00.000Z", "2026-05-01T11:30:00.000Z"],
    ["6mo", "2026-08-31T12:30:00.000Z", "2027-02-28T13:30:00.000Z"],
    ["1y", "2028-02-29T12:30:00.000Z", "2029-02-28T12:30:00.000Z"],
  ] as const)(
    "resolves %s with calendar month-end clamping",
    (policy, start, expected) => {
      const now = new Date(start);
      expect(expirationFromPolicy(policy, now)).toBe(expected);
      expect(now.toISOString()).toBe(start);
    },
  );
  it("materializes relative time on every application and only returns PATCH/database fields", () => {
    const preset = { ...settings, expiration_policy: "30d" as const };
    const first = materializePreset(preset, new Date("2026-01-01T00:00:00Z"));
    const second = materializePreset(preset, new Date("2026-02-01T00:00:00Z"));
    expect(first.expires_at).toBe("2026-01-31T00:00:00.000Z");
    expect(second.expires_at).toBe("2026-03-03T00:00:00.000Z");
    expect(first).not.toHaveProperty("expiration_policy");
    expect(galleryUpdate.parse(first)).toEqual(first);
  });
});

describe("safe reusable presets", () => {
  it("provides every requested delivery preset", () => {
    expect(BUILTIN_PRESETS.map((p) => p.name)).toEqual(
      expect.arrayContaining([
        "Standard client delivery",
        "Graduation",
        "Couples",
        "Weddings",
        "Private delivery",
      ]),
    );
    expect(
      BUILTIN_PRESETS.find((p) => p.id === "proofing")?.settings.proofing
        .enabled,
    ).toBe(true);
  });
  it("defaults old preset rows to client-only access and no expiration", async () => {
    const legacy = Object.fromEntries(
      Object.entries(settings).filter(
        ([key]) =>
          !["privacy", "expiration_policy", "require_download_email"].includes(
            key,
          ),
      ),
    );
    const db = {
      from: () => ({
        select: () => ({
          order: async () => ({
            data: [{ id: "old", settings: legacy }],
            error: null,
          }),
        }),
      }),
    } as unknown as SupabaseClient;
    expect(
      (await listPresets(db)).find((p) => p.id === "old")?.settings,
    ).toMatchObject({
      privacy: "client_only",
      expiration_policy: "never",
      require_download_email: false,
    });
  });
  it("copies current settings by allowlist and requires an explicit relative policy", () => {
    const gallery = {
      ...settings,
      privacy: "password",
      expires_at: "2026-12-20T00:00:00Z",
      password: "secret",
      password_hash: "secret hash",
      download_pin: "1234",
      client_email: "private@example.invalid",
      cover_photo_id: "private-cover",
      proofing: { ...settings.proofing, deadline: "2026-12-20T00:00:00Z" },
    } as unknown as AdminGallery;
    const saved = settingsFromGallery(gallery, "90d");
    expect(saved).toMatchObject({
      privacy: "client_only",
      expiration_policy: "90d",
      proofing: { deadline: null },
    });
    for (const key of [
      "password",
      "password_hash",
      "download_pin",
      "client_email",
      "cover_photo_id",
      "expires_at",
    ])
      expect(saved).not.toHaveProperty(key);
  });
  it.each([
    "password",
    "password_hash",
    "download_pin",
    "client_email",
    "expires_at",
  ])("rejects %s in saved settings", (key) => {
    expect(
      presetSettingsSchema.safeParse({ ...settings, [key]: "sensitive" })
        .success,
    ).toBe(false);
  });
  it("rejects password privacy without capturing a password requirement or secret", () => {
    expect(
      presetSettingsSchema.safeParse({ ...settings, privacy: "password" })
        .success,
    ).toBe(false);
  });
  it("sanitizes absolute proofing deadlines before saving", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: {}, error: null });
    await savePreset(
      { rpc } as unknown as SupabaseClient,
      presetInput.parse({
        name: "Reusable",
        settings: {
          ...settings,
          expiration_policy: "6mo",
          proofing: { ...settings.proofing, deadline: "2026-12-20T00:00:00Z" },
        },
      }),
    );
    expect(rpc.mock.calls[0][1].p_settings).toMatchObject({
      expiration_policy: "6mo",
      proofing: { deadline: null },
    });
    expect(rpc.mock.calls[0][1].p_settings).not.toHaveProperty("expires_at");
  });
  it("resolves the saved default at creation time without leaking the policy column", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    const db = {
      from: () => ({
        select: () => ({
          order: async () => ({
            data: [
              {
                id: "saved",
                is_default: true,
                settings: {
                  ...settings,
                  privacy: "unlisted",
                  expiration_policy: "30d",
                },
              },
            ],
            error: null,
          }),
        }),
      }),
    } as unknown as SupabaseClient;
    expect(await resolvePreset(db)).toMatchObject({
      privacy: "unlisted",
      expires_at: "2027-01-09T12:00:00.000Z",
    });
    expect(await resolvePreset(db)).not.toHaveProperty("expiration_policy");
    expect(await resolvePreset(db, "none")).toBeNull();
  });
});
