import { expect, test } from "@playwright/test";
import { mockAdmin } from "./fixtures";

for (const [width, colorScheme] of [
  [390, "dark"],
  [1280, "light"],
] as const) {
  test("booking approval protects the reviewed price at " + width, async ({ page }) => {
    await mockAdmin(page);
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme });
    const writes: string[] = [];
    const session = {
      name: "Casey Synthetic",
      date: "2028-05-05",
      time: "15:30",
      location: "Baker Beach",
      packageKey: "graduation:standard",
      extras: {},
      people: 1,
      discount: 0,
      base: null,
      retainer: null,
      travel: null,
      reason: "",
      county: "",
      notes: "",
      internal: "",
    };
    const fixture = {
      person: { id: 52, name: session.name, email: "casey@example.org" },
      mode: { enabled: true, send: true, gallery: true },
      row: { state: "ready", revision: 3, total: 42500, deposit: 21250, invoice_id: "synthetic", facts: session },
      gallery: { status: "draft" },
      preview: {
        contract: "Practice agreement",
        blockers: [],
        hash: "reviewed",
        invoice: {
          number: 2010,
          client: { name: session.name },
          session,
          lines: [],
          payments: [],
          taxCents: 0,
          totalCents: 42500,
          instructions: { methods: [] },
        },
      },
    };
    await page.route("**/api/admin/booking-approvals**", async (route) => {
      const req = route.request();
      if (req.method() === "GET") return route.fulfill({ json: fixture });
      const body = req.postDataJSON();
      if (body.action === "price") {
        const total = body.facts.packageKey === "graduation:mini" ? 32500 : 42500;
        return route.fulfill({
          json: {
            total,
            deposit: total / 2,
            items: [{ unit_cents: total, name: "Graduation", quantity: 1 }],
            schedule: [],
            tax: 0,
            card: { base: total, fee: 0 },
          },
        });
      }
      writes.push(body.action);
      return route.fulfill({ status: 409, json: { error: "Booking changed. Reload." } });
    });
    await page.goto("/admin/booking-approvals?inquiry=52");
    const send = page.getByRole("button", { name: "Approve & send both" });
    await expect(send).toBeEnabled();
    await page.getByText("Contract preview", { exact: true }).click();
    await expect(page.getByText("Practice agreement")).toBeVisible();
    await page.getByLabel("Session package").selectOption("graduation:mini");
    await expect(send).toBeDisabled();
    await expect(page.getByText("$325.00", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Booking changed");
    await expect(page.getByLabel("Session package")).toHaveValue("graduation:mini");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(writes).toEqual(["save"]);
  });
}
