// @vitest-environment jsdom
import React, { useState } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BUILTIN_PRESETS } from "@/lib/galleries/presetCatalog";
import type { AdminGallery } from "@/lib/galleries/types";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/galleries/client/api", async (original) => ({
  ...(await original<typeof import("@/lib/galleries/client/api")>()),
  galleryApi: api,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
import PresetPanel from "@/app/admin/galleries/PresetPanel";
import ExpirationField from "@/app/admin/galleries/ExpirationField";
import NewGallery from "@/app/admin/galleries/NewGallery";

const gallery = {
  ...BUILTIN_PRESETS[0].settings,
  id: "gallery",
  privacy: "password",
  expires_at: "2026-12-20T00:00:00Z",
  client_name: "Private client",
  client_email: "private@example.invalid",
} as unknown as AdminGallery;
const showToast = vi.fn();
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("offers every expiration shortcut and preserves custom dates", () => {
  function Harness() {
    const [value, setValue] = useState<string | null>(null);
    return (
      <>
        <ExpirationField value={value} onChange={setValue} />
        <output>{value ?? "never"}</output>
      </>
    );
  }
  render(<Harness />);
  for (const name of [
    "Never expires",
    "30 days",
    "90 days",
    "6 months",
    "1 year",
    "Custom expiration date",
  ])
    expect(screen.getByRole("option", { name })).toBeTruthy();
  fireEvent.change(
    screen.getByRole("combobox", { name: "Gallery expiration" }),
    { target: { value: "30d" } },
  );
  const delta =
    Date.parse(screen.getByRole("status").textContent!) - Date.now();
  expect(delta).toBeGreaterThan(30 * 86_400_000 - 3_601_000);
  expect(delta).toBeLessThanOrEqual(30 * 86_400_000 + 3_600_000);
  fireEvent.change(screen.getByLabelText("Expires at (Pacific time)"), {
    target: { value: "2028-05-06T12:30" },
  });
  expect(
    (
      screen.getByRole("combobox", {
        name: "Gallery expiration",
      }) as HTMLSelectElement
    ).value,
  ).toBe("custom");
  expect(screen.getByRole("status").textContent).toBe(
    "2028-05-06T19:30:00.000Z",
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Gallery expiration" }),
    { target: { value: "never" } },
  );
  expect(screen.getByRole("status").textContent).toBe("never");
});

it("requires confirmation then sends materialized expiration and safe privacy to PATCH", async () => {
  const preset = {
    ...BUILTIN_PRESETS[0],
    settings: {
      ...BUILTIN_PRESETS[0].settings,
      privacy: "unlisted" as const,
      expiration_policy: "30d" as const,
    },
  };
  api.mockImplementation(async (_path, _body, method) =>
    method === "PATCH" ? { gallery } : { presets: [preset] },
  );
  const onSave = vi.fn();
  render(
    <PresetPanel gallery={gallery} onSave={onSave} showToast={showToast} />,
  );
  await screen.findByRole("option", { name: preset.name });
  fireEvent.change(
    screen.getByRole("combobox", { name: "Collection preset" }),
    { target: { value: preset.id } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply preset" }));
  expect(api.mock.calls.some((call) => call[2] === "PATCH")).toBe(false);
  expect(
    screen.getByText(/Changing privacy invalidates existing access/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(gallery));
  const payload = api.mock.calls.find((call) => call[2] === "PATCH")![1];
  expect(payload.privacy).toBe("unlisted");
  expect(Date.parse(payload.expires_at) - Date.now()).toBeGreaterThan(
    30 * 86_400_000 - 3_601_000,
  );
  expect(payload).not.toHaveProperty("expiration_policy");
});

it("saves current privacy safely with an explicitly selected reusable expiration", async () => {
  api.mockResolvedValue({ presets: [] });
  render(
    <PresetPanel gallery={gallery} onSave={vi.fn()} showToast={showToast} />,
  );
  expect(
    screen.getByText(/will save as client-only secure-link access/),
  ).toBeTruthy();
  fireEvent.change(
    screen.getByRole("textbox", { name: "Save current settings as" }),
    { target: { value: "My settings" } },
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Saved preset expiration" }),
    { target: { value: "6mo" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Save preset" }));
  await waitFor(() => expect(showToast).toHaveBeenCalledWith("Preset saved"));
  const payload = api.mock.calls.find(
    (call) => call[1]?.name === "My settings",
  )![1];
  expect(payload.settings).toMatchObject({
    privacy: "client_only",
    expiration_policy: "6mo",
  });
  expect(payload.settings).not.toHaveProperty("expires_at");
  expect(payload.settings).not.toHaveProperty("client_email");
});

it("shows effective default-preset privacy and allows custom access after opting out", async () => {
  api.mockResolvedValue({
    clients: [],
    bookings: [],
    inquiries: [],
    categories: [],
    truncated: false,
    presets: [
      {
        ...BUILTIN_PRESETS[0],
        is_default: true,
        settings: { ...BUILTIN_PRESETS[0].settings, privacy: "unlisted" },
      },
    ],
  });
  render(<NewGallery close={vi.fn()} showToast={showToast} />);
  await screen.findByText(/Access comes from/);
  const privacy = screen.getByRole("combobox", {
    name: /Who can view/,
  }) as HTMLSelectElement;
  expect(privacy.disabled).toBe(true);
  expect(privacy.value).toBe("unlisted");
  fireEvent.change(
    screen.getByRole("combobox", { name: "Collection preset" }),
    { target: { value: "none" } },
  );
  expect(privacy.disabled).toBe(false);
  fireEvent.change(privacy, { target: { value: "password" } });
  expect(
    screen.getByLabelText("Gallery password · at least 8 characters"),
  ).toBeTruthy();
});
