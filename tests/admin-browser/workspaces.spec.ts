import { expect, test } from "@playwright/test";
import { mockAdmin } from "./fixtures";

test("dashboard workspace links follow browser history", async ({ page }) => {
  await mockAdmin(page);
  await page.goto("/admin");
  const workspaces = page.getByRole("navigation", { name: "Manage client work" });
  await workspaces.getByRole("link", { name: "Invoices" }).click();
  await expect(page.getByRole("searchbox", { name: "Search invoices" })).toBeVisible();
  await page.goBack();
  await expect(workspaces).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("searchbox", { name: "Search invoices" })).toBeVisible();
  await page.getByRole("button", { name: /Home$/ }).first().click();
  await workspaces.getByRole("link", { name: "Invoices" }).click();
  await expect(page.getByRole("searchbox", { name: "Search invoices" })).toBeVisible();
});
