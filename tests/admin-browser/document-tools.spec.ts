import { expect, test, type Locator } from "@playwright/test";
import { mockAdmin } from "./fixtures";

function activate(item: Locator, touch: boolean) {
  return touch ? item.tap() : item.click();
}

test.beforeEach(async ({ page }) => {
  await mockAdmin(page);
});

// All API calls use synthetic fixtures. Opening a tool must never write or send.
for (const [tab, label] of [
  ["contracts", "Contract settings"], ["contracts", "Templates"], ["contracts", "Practice contract"],
  ["invoices", "Payment settings"], ["invoices", "Practice invoice"],
] as const) {
  test(`${tab} opens ${label} on first activation`, async ({ page, hasTouch }) => {
    const writes: string[] = [];
    const errors: string[] = [];
    page.on("request", request => {
      const path = new URL(request.url()).pathname;
      // The dashboard independently polls the inbox with a mocked POST.
      if (request.method() !== "GET" && path.startsWith("/api/") && path !== "/api/admin/inquiries/refresh") writes.push(path);
    });
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`/admin?tab=${tab}`);
    const trigger = page.getByLabel(`${tab} tools`, { exact: false });
    await activate(trigger, hasTouch);
    const item = page.getByRole("button", { name: label, exact: true });
    await activate(item, hasTouch);
    if (label.startsWith("Practice")) {
      const dialog = page.getByRole("dialog", { name: label });
      await expect(dialog.getByRole("button", { name: `Start a ${label.toLowerCase()}` })).toBeEnabled();
      await expect(dialog.getByText("practice@example.test", { exact: false })).toBeVisible();
      await activate(dialog.getByRole("button", { name: "Close" }), hasTouch);
      await expect(dialog).toHaveCount(0);
      await expect(item).toBeHidden();
    } else {
      await expect(page.getByRole("heading", { name: label, exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: label === "Templates" ? "New template" : "Save settings" })).toBeEnabled();
    }
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("dismisses with the trigger, an outside press and Escape", async ({ page, hasTouch }) => {
  await page.goto("/admin?tab=contracts");
  const trigger = page.getByLabel("Contracts tools");
  const item = page.getByRole("button", { name: "Practice contract" });
  await activate(trigger, hasTouch);
  await expect(item).toBeVisible();
  await activate(trigger, hasTouch);
  await expect(item).toBeHidden();
  await activate(trigger, hasTouch);
  await activate(page.getByRole("heading", { name: "Contracts", exact: true }), hasTouch);
  await expect(item).toBeHidden();
  await trigger.press("Enter");
  await item.press("Escape");
  await expect(item).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("activates the invoice export link once and closes Tools", async ({ page, hasTouch }) => {
  let requests = 0;
  await page.route("**/api/admin/invoices/export", route => {
    requests++;
    // Keep the list mounted so we can observe dismissal after native link activation.
    return route.fulfill({ status: 204 });
  });
  await page.goto("/admin?tab=invoices");
  await activate(page.getByLabel("Invoices tools"), hasTouch);
  const link = page.getByRole("link", { name: "Export CSV" });
  await Promise.all([page.waitForRequest("**/api/admin/invoices/export"), activate(link, hasTouch)]);
  await expect(page.getByLabel("Invoices tools")).toBeVisible();
  await expect(link).toBeHidden();
  expect(requests).toBe(1);
});

test("the practice picker shows only practice contracts", async ({ page, hasTouch }) => {
  await page.route("**/api/admin/practice", route => route.fulfill({ json: {
    clientName: "Practice client", inbox: "practice@example.test", invoices: [],
    contracts: [{ id: "practice-only", number: 9001, status: "sent", email: "practice@example.test", createdAt: "2027-03-10" }],
  } }));
  await page.goto("/admin?tab=contracts");
  await expect(page.getByRole("button", { name: /Ana Synthetic/ }).first()).toBeVisible();
  await activate(page.getByLabel("Contracts tools"), hasTouch);
  await activate(page.getByRole("button", { name: "Practice contract", exact: true }), hasTouch);
  const picker = page.getByRole("dialog", { name: "Practice contract" }).getByRole("list", { name: "Practice contracts" });
  await expect(picker.getByRole("button", { name: "Open practice contract #9001" })).toBeVisible();
  await expect(picker.getByRole("button")).toHaveCount(1);
});
