import { expect, test, type Locator, type Page } from "@playwright/test";
import { CONTRACT_ID, INVOICE_ID, mockAdmin } from "./fixtures";

function activate(item: Locator, touch: boolean) {
  return touch ? item.tap() : item.click();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/track-event", route => route.fulfill({ status: 204 }));
});

async function openHeader(page: Page, touch: boolean) {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Open menu", exact: true });
  if (touch) await activate(toggle, touch);
  return page.getByRole("navigation", { name: "Main navigation" });
}

test("switching header groups keeps the original tap target", async ({ page, hasTouch }) => {
  const nav = await openHeader(page, hasTouch);
  for (const name of [/Work/, /Rates|Pricing/, /Guides/, /Work/]) {
    const summary = nav.locator("summary").filter({ hasText: name });
    await activate(summary, hasTouch);
    await expect(nav.locator("details[open] summary")).toHaveText([name]);
    await expect(page).toHaveURL(/\/$/);
  }
  await activate(nav.getByRole("link", { name: /^(Blog|Journal)$/ }), hasTouch);
  await expect(page).toHaveURL(/\/blog$/);
});

test("client login below an expanded group opens the login page", async ({ page, hasTouch }) => {
  const nav = await openHeader(page, hasTouch);
  await activate(nav.locator("summary").filter({ hasText: "Guides" }), hasTouch);
  await activate(nav.getByRole("link", { name: /client login/i }), hasTouch);
  await expect(page).toHaveURL(/\/login$/);
});

test("blog sort closes on a second press and still changes order", async ({ page, hasTouch }) => {
  await page.goto("/blog");
  const trigger = page.getByRole("button", { name: /Sort posts/ });
  const menu = page.getByRole("menu", { name: "Sort posts" });
  await activate(trigger, hasTouch);
  await expect(menu.getByRole("menuitemradio", { name: "Newest first" })).toBeFocused();
  await activate(trigger, hasTouch);
  await expect(menu).toBeHidden();
  await activate(trigger, hasTouch);
  await activate(menu.getByText("Oldest first"), hasTouch);
  await expect(page).toHaveURL(/sort=oldest/);
  await expect(trigger).toHaveAccessibleName("Sort posts: Oldest first");
  await trigger.press("Enter");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(menu).toBeHidden();
});

test.describe("Darkroom", () => {
  test.beforeEach(async ({ page }) => {
    await mockAdmin(page);
  });

  test("workspace search reveals the selected tools immediately", async ({ page, hasTouch }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin?tab=contracts");
    const nav = page.getByRole("navigation", { name: "Admin navigation" });
    await activate(nav.locator("summary"), hasTouch);
    await activate(nav.getByRole("button", { name: /Search tabs/ }), hasTouch);
    const query = page.getByPlaceholder(/Jump to a tab/);
    await query.fill("Invoices");
    await activate(query.locator("../..").getByRole("button", { name: /Invoices/ }), hasTouch);
    await expect(nav.locator("details")).not.toHaveAttribute("open", "");
    await activate(page.getByLabel("Invoices tools"), hasTouch);
    await expect(page.getByRole("button", { name: "Payment settings" })).toBeVisible();
    await expect(page).toHaveURL(/tab=invoices/);
  });

  test("tab selection survives reload and Back restores the document", async ({ page, hasTouch }) => {
    await page.goto(`/admin?tab=contracts&contract=${CONTRACT_ID}`);
    const editor = page.getByText("Portrait Photography Services Agreement", { exact: true }).first();
    await expect(editor).toBeVisible();
    if (hasTouch) await page.getByRole("navigation", { name: "Admin navigation" }).locator("summary").tap();
    await activate(page.getByRole("button", { name: /Invoices$/ }).first(), hasTouch);
    await expect(page.getByLabel("Invoices tools")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\?tab=invoices$/);
    await page.reload();
    await expect(page.getByLabel("Invoices tools")).toBeVisible();
    await page.goBack();
    await expect(editor).toBeVisible();
    await page.goForward();
    await expect(page.getByLabel("Invoices tools")).toBeVisible();
  });

  test("Quick Format keeps the suggestion focused after Tab", async ({ page, browserName }) => {
    await page.goto("/admin?tab=format");
    const input = page.getByPlaceholder(/Client name/);
    await input.fill("Ana");
    const choice = page.getByRole("button", { name: /Ana Synthetic/ });
    await expect(choice).toBeVisible();
    // Option+Tab includes buttons in WebKit’s keyboard focus order.
    await input.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
    await expect(choice).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("Ana Synthetic");
    await expect(input).toBeFocused();
  });

  test("Quick Format selects a suggestion by keyboard and by pointer", async ({ page, hasTouch }) => {
    await page.goto("/admin?tab=format");
    const input = page.getByPlaceholder(/Client name/);
    await input.fill("Ana");
    const choice = page.getByRole("button", { name: /Ana Synthetic/ });
    await expect(choice).toBeVisible();
    await input.press("ArrowDown");
    await expect(choice).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(input).toHaveValue("Ana Synthetic");
    await input.fill("Ana");
    await activate(choice, hasTouch);
    await expect(input).toHaveValue("Ana Synthetic");
    await expect(choice).toBeHidden();
  });

  test("Revenue help stays on screen and above the card", async ({ page, hasTouch }) => {
    await page.goto("/admin?tab=payments");
    const tips = page.getByRole("button", { name: /How this is calculated/ });
    const tip = page.getByRole("tooltip");
    for (const index of [0, 1, 2, 4, 6]) {
      const trigger = tips.nth(index);
      await trigger.scrollIntoViewIfNeeded();
      if (hasTouch) expect((await trigger.boundingBox())?.width).toBeGreaterThanOrEqual(44);
      await activate(trigger, hasTouch);
      await expect(tip).toBeVisible();
      await expect(tip).toBeInViewport({ ratio: 1 });
      expect(await tip.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + 10, r.top + 10));
      })).toBe(true);
      await activate(trigger, hasTouch);
      await expect(tip).toBeHidden();
    }
    await tips.first().focus();
    await expect(tip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
  });

  for (const [query, label] of [
    [`contracts&contract=${CONTRACT_ID}`, /^More$/],
    [`invoices&invoice=${INVOICE_ID}`, /^Actions/],
  ] as const) {
    test(`editor ${label} dismisses on outside press and Escape`, async ({ page, hasTouch }) => {
      await page.goto(`/admin?tab=${query}`);
      const summary = page.locator("summary").filter({ hasText: label }).first();
      const menu = summary.locator("..");
      await activate(summary, hasTouch);
      await expect(menu).toHaveJSProperty("open", true);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveJSProperty("open", false);
      await activate(summary, hasTouch);
      await expect(menu).toHaveJSProperty("open", true);
      if (hasTouch) await page.touchscreen.tap(4, 112);
      else await page.mouse.click(4, 112);
      await expect(menu).toHaveJSProperty("open", false);
      await summary.press("Enter");
      await expect(menu).toHaveJSProperty("open", true);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveJSProperty("open", false);
      await expect(summary).toBeFocused();
      await activate(summary, hasTouch);
      if (query.startsWith("contracts")) {
        await activate(menu.getByText("Refresh from booking"), hasTouch);
        const dialog = page.getByRole("dialog", { name: "Refresh from booking?" });
        await expect(dialog).toBeVisible();
        await expect(menu).toHaveJSProperty("open", false);
        await activate(dialog.getByRole("button", { name: "Cancel" }), hasTouch);
        await expect(dialog).toBeHidden();
      } else {
        await activate(menu.getByText("Open the booking"), hasTouch);
        await expect(page).toHaveURL(/\/admin\/conversation\/501$/);
      }
    });
  }
});

test("contact preserves edits on retry and sends one current request", async ({ page, baseURL, hasTouch }) => {
  test.skip(process.env.BROWSER_FIXTURES !== "1", "Synthetic local contact only");
  expect(baseURL).toBe("http://localhost:3100");
  await mockAdmin(page);
  const bodies: Record<string, unknown>[] = [];
  await page.route("**/api/contact", async route => {
    bodies.push(route.request().postDataJSON());
    if (bodies.length === 1) return route.fulfill({ status: 503, json: { error: "Please retry" } });
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/contact?sessionType=Graduation+Portrait&package=Graduates&duration=90+minutes&location=First&estimatedTotal=975");
  const submit = page.locator("form .submit-btn");
  await expect(page.locator("#sessionType")).toHaveValue("Graduation Portrait");
  await expect(page.locator("#location")).toHaveValue("First");
  await activate(submit, hasTouch);
  expect(bodies).toHaveLength(0);
  await page.locator("#name").fill("Test Visitor");
  await page.locator("#email").fill("visitor@example.invalid");
  await page.locator("#message").fill("Synthetic inquiry for a small group");
  await page.locator("#location").fill("Second");
  const summary = page.getByRole("region", { name: "Your session request" });
  await expect(summary).toContainText("90 minutes");
  await expect(summary).not.toContainText("$975");
  await activate(submit, hasTouch);
  await expect(page.locator(".contact-error")).toContainText("Please retry");
  await expect(page.locator("#location")).toHaveValue("Second");
  await page.locator("#sessionType").selectOption("Family Session");
  await expect(summary).not.toContainText("Graduates");
  await submit.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/contact\/thanks$/);
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toMatchObject({ sessionType: "Family Session", location: "Second" });
  expect(bodies[1].message).not.toMatch(/First|Graduates|975|90 minutes/);
  expect(bodies[1]).not.toHaveProperty("intentPackage");
});
