import { expect, test } from "@playwright/test";
import { mockAdmin } from "./fixtures";
import { contrastFailures } from "./contrast";
import { INQUIRY_SELECT } from "../../lib/adminInquiries";

const draftUrl = "https://mail.google.com/mail/u/0/#drafts/abc";
const status = {
  mode: "live", canPreview: true, canLive: true, health: "Watching Gmail", pending: 1,
  lastSync: "2027-06-03T12:00:00Z", watchExpires: "2027-06-09T12:00:00Z", spend: 4.32, warning: 4, budget: 5,
  items: [{
    id: "job1", threadId: "abc", inquiryId: 501, state: "drafted", reason: null, draftUrl,
    threadUrl: "https://mail.google.com/mail/u/0/#all/abc", canRetry: false, candidates: [],
  }, {
    id: "job2", threadId: "def", inquiryId: null, state: "review", reason: "Two matching sessions", draftUrl: null,
    threadUrl: "https://mail.google.com/mail/u/0/#all/def", canRetry: false, candidates: [
      { id: 502, name: "June portraits" }, { id: 503, name: "September portraits" },
    ],
  }],
};

test.beforeEach(async ({ page, baseURL }) => {
  expect(new URL(baseURL!).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);
  await mockAdmin(page);
  await page.route("**/api/gmail/status", route => route.fulfill({ json: { connected: true, email: "studio@example.test" } }));
  await page.route("**/api/gmail/inbox?*", route => route.fulfill({ json: { threads: [{
    messageId: "aaa", threadId: "abc", fromName: "Ana Synthetic", fromEmail: "ana@example.com",
    subject: "June portraits", snippet: "Where should we park?", timestamp: Date.now(), messageCount: 3, isUnread: true,
  }] } }));
  await page.route("**/api/admin/inbox-assistant*", route => route.fulfill({ json: route.request().method() === "POST" ? { ok: true } : status }));
});

for (const width of [375, 1440]) {
  test(`automatic reply review at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: width === 375 ? "dark" : "light" });
    await page.goto("/admin");
    const summary = page.getByText("Inbox assistant", { exact: true });
    await expect(summary).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("link", { name: /Review draft in Gmail/ })).toHaveAttribute("href", draftUrl);
    await expect(page.getByRole("button", { name: "Draft Reply" })).toHaveCount(0);
    await summary.click();
    const panel = page.getByRole("region", { name: "Inbox assistant" });
    await expect(panel.getByText("Two matching sessions")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Link session" })).toBeDisabled();
    await expect(panel.getByRole("button", { name: "Off" })).toBeEnabled();
    await expect(panel.getByRole("button", { name: "Live", exact: true })).toHaveAttribute("aria-pressed", "true");
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await contrastFailures(panel)).toEqual([]);
  });
}

test("conversation keeps an unsaved CRM edit while Gmail draft status refreshes", async ({ page }) => {
  const reports: unknown[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().endsWith("/api/admin/inbox-assistant")) reports.push(request.postDataJSON());
  });
  await page.addInitScript(() => localStorage.setItem("draft_501", "Unsent personal note"));
  await page.goto("/admin/conversation/501");
  await expect(page.getByRole("link", { name: /Review draft in Gmail/ })).toHaveAttribute("href", draftUrl, { timeout: 20000 });
  const editor = page.getByText("Unsent personal note", { exact: true });
  await expect(editor).toBeVisible();
  await editor.fill("Unsent revised note");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("Unsent revised note", { exact: true })).toBeVisible();
  const expected = { inquiryId: 501, editing: true, editorId: expect.any(String) };
  await expect.poll(() => reports).toEqual([expected]);
  await page.getByPlaceholder(/Write your reply here/).fill("");
  await expect.poll(() => reports).toEqual([expected, { ...expected, editing: false }]);
});

test("conversation distinguishes issue time from verified delivery", async ({ page }) => {
  const issuedAt = "2027-06-02T13:00:00Z";
  const inquiry = {
    ...Object.fromEntries(INQUIRY_SELECT.split(",").map(key => [key, null])),
    id: 501, name: "Ana Synthetic", email: "ana@example.com", message: "June portraits",
    status: "new", created_at: "2027-05-20T00:00:00Z", invoice_sent_at: issuedAt,
  };
  const resource = { id: "1", label: "Invoice", href: "/admin", status: "issued", issuedAt };
  await page.route("**/api/admin/inquiries?id=501", route => route.fulfill({ json: { inquiry } }));
  await page.route("**/api/admin/inquiries/501/resources", route => route.fulfill({ json: {
    invoices: [resource], contracts: [{ ...resource, label: "Contract", sentAt: "2027-06-03T13:00:00Z" }], galleries: [],
  } }));
  await page.goto("/admin/conversation/501");
  await expect(page.getByRole("button", { name: "Invoice sent: Mark as done" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Contract sent: Jun 3, 2027" })).toBeDisabled();
});
