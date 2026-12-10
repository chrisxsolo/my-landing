import { test, expect } from "@playwright/test";
import {
  newGallery,
  upload,
  drain,
  publish,
  request,
} from "../gallery-local/support";
let gallery: Awaited<ReturnType<typeof newGallery>>;
test.beforeAll(async () => {
  gallery = await newGallery({
    title: "Phase 2 browser practice",
    privacy: "unlisted",
    is_practice: true,
    preset_id: "none",
  });
  const photo = await upload(gallery.id, "Selection.jpg");
  await drain();
  await request(`/api/admin/galleries/${gallery.id}`, "PATCH", {
    cover_photo_id: photo.id,
    proofing: {
      favorites_enabled: true,
      enabled: true,
      notes_enabled: true,
      selection_mode: "exact",
      selection_limit: 1,
      deadline: null,
      allow_changes_after_submission: false,
    },
  });
  await publish(gallery.id);
});
test("client favorites persist notes, open fresh media and lock on submission at mobile width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/gallery/${gallery.slug}`);
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("List name", { exact: true }).fill("Album selections");
  await page.getByRole("button", { name: "Save list", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Add Selection.jpg to favorites",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 1" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "View favorites", exact: true })
    .click();
  await page
    .getByLabel("Note for Selection.jpg", { exact: true })
    .fill("Keep the full frame.");
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && r.url().includes("/favorites/"),
  );
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 1" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "View favorites", exact: true })
    .click();
  await expect(
    page.getByLabel("Note for Selection.jpg", { exact: true }),
  ).toHaveValue("Keep the full frame.");
  await page
    .getByRole("button", { name: "Open Selection.jpg", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Photograph 1 of 1" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Submit selections", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm submission", exact: true })
    .click();
  await expect(
    page.getByText(/Your selections have been submitted/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Rename", exact: true }),
  ).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("admin saves design, reviews proofing and prepares a local delivery draft without contacting Gmail", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "admin_session",
      value: "local-gallery-testing-only",
      domain: "localhost",
      path: "/",
    },
  ]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const gmail: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("googleapis.com")) gmail.push(r.url());
  });
  await page.goto(`/admin/galleries/${gallery.id}`);
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Cover style", exact: true })
    .selectOption("none");
  await page
    .getByRole("combobox", { name: "Photo layout", exact: true })
    .selectOption("uniform");
  await page
    .getByRole("combobox", { name: "Background", exact: true })
    .selectOption("warm");
  await page.getByRole("button", { name: "Save design", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Gallery design saved");
  const preview = await context.newPage();
  await preview.goto(`/gallery/${gallery.slug}?preview=1`);
  await expect(preview.locator("main")).toHaveAttribute(
    "data-layout",
    "uniform",
  );
  await expect(
    preview.getByRole("region", { name: "Gallery cover" }),
  ).toHaveCount(0);
  await expect(
    preview.getByRole("button", { name: "New list", exact: true }),
  ).toHaveCount(0);
  await preview.close();
  await page.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Album selections", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Delivery", exact: true }).click();
  await page
    .getByRole("button", { name: "Prepare delivery draft", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Recipient", exact: true }),
  ).toHaveValue("practice@example.invalid");
  await page
    .getByRole("textbox", { name: "Personal message", exact: true })
    .fill("Your practice photographs are ready.");
  await page
    .getByRole("button", { name: "Save changes & preview", exact: true })
    .click();
  await expect(
    page
      .frameLocator('iframe[title="Delivery email preview"]')
      .getByText("Your practice photographs are ready.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Export email (.eml)", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Activity", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Gallery activity" }),
  ).toBeVisible();
  await expect(
    page.getByText("delivery draft created", { exact: true }),
  ).toBeVisible();
  expect(gmail).toEqual([]);
  expect(errors).toEqual([]);
  await page.screenshot({
    path: "/tmp/gallery-phase2-admin.png",
    fullPage: true,
  });
  await page.goto("/admin/galleries/storage");
  await expect(
    page.getByRole("heading", { name: "Storage & costs" }),
  ).toBeVisible();
  await page.getByLabel("Storage workspace").selectOption("true");
  await expect(page.locator(`a[href="/admin/galleries/${gallery.id}"]`)).toBeVisible();
});
