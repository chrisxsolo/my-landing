import { test, expect } from "@playwright/test";
import { contrastOf, contrastFailures } from "./contrast";

import { mockAdmin, INVOICE_ID, CONTRACT_ID } from "./fixtures";

test.beforeEach(async ({ page }) => mockAdmin(page));

for (const width of [1440, 390]) {
  test(`invoice labels and placeholders have readable computed contrast at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin?tab=invoices");
    const shell = page.locator('[data-admin-theme]').first();
    await expect(shell).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(shell).toHaveCSS('color-scheme', 'light');
    await expect(page.getByRole('combobox', {name: 'Sort invoices'})).toHaveCSS('color-scheme', 'light');
    const selection = page.getByText("Select invoices", { exact: true });
    await expect(selection).toBeVisible();
    expect((await contrastOf(selection)).ratio).toBeGreaterThanOrEqual(4.5);
    const muted = page.getByText("Outstanding", { exact: true }).first();
    expect((await contrastOf(muted)).ratio).toBeGreaterThanOrEqual(4.5);
    const input = page.locator('input[placeholder]').filter({ visible: true }).first();
    expect((await contrastOf(input, "::placeholder")).ratio).toBeGreaterThanOrEqual(4.5);
  });
}

for (const width of [1440, 390]) {
  test(`selection, dialog, disabled, focus and dropdown states at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.goto('/admin?tab=invoices');
    await page.getByRole('checkbox',{name:'Select invoice #2001 for Ana Synthetic',exact:true}).check();
    await page.screenshot({path:`/tmp/admin-invoices-${width}.png`,fullPage:true});
    const selected = page.getByText('1 selected',{exact:true});
    expect((await contrastOf(selected)).ratio).toBeGreaterThanOrEqual(4.5);
    const copy = page.getByRole('button',{name:'Copy to new drafts (1)'});
    await copy.hover();
    expect((await contrastOf(copy)).ratio).toBeGreaterThanOrEqual(4.5);
    const input = page.getByRole('searchbox',{name:'Search invoices'});
    await input.focus();
    expect((await contrastOf(input,undefined,'outlineColor')).ratio).toBeGreaterThanOrEqual(3);
    expect((await contrastOf(input,undefined,'borderTopColor')).ratio).toBeGreaterThanOrEqual(3);
    expect((await contrastOf(page.getByRole('combobox',{name:'Sort invoices'}).locator('option').first())).ratio).toBeGreaterThanOrEqual(4.5);
    const link = page.getByRole('link',{name:'Client profile',exact:true});
    await expect(link).toHaveCSS('text-decoration-line','underline');
    expect((await contrastOf(link)).ratio).toBeGreaterThanOrEqual(4.5);
    await page.getByRole('button',{name:'Void unpaid invoices (1)'}).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect((await contrastOf(dialog.locator('p').first())).ratio).toBeGreaterThanOrEqual(4.5);
    const confirm = dialog.getByRole('button',{name:/Confirm void/});
    await expect(confirm).toBeDisabled();
    expect((await contrastOf(confirm)).ratio).toBeGreaterThanOrEqual(4.5);
    expect((await contrastOf(dialog.getByRole('textbox'))).ratio).toBeGreaterThanOrEqual(4.5);
    await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  });

  test(`paper invoice and nested light gallery stay light at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    for (const colorScheme of ['dark','light'] as const) {
      await page.emulateMedia({colorScheme});
      await page.goto(`/admin?tab=invoices&invoice=${INVOICE_ID}`);
      const paper = page.locator('[data-invoice-workspace]');
      await expect(paper).toBeVisible();
      await expect(paper).toHaveCSS('background-color','rgb(255, 255, 255)');
      await expect(paper).toHaveCSS('color','rgb(17, 17, 17)');
      await expect(paper).toHaveCSS('color-scheme','light');
      await page.goto('/admin?tab=galleries');
      const gallery=page.locator('[data-admin-theme="light"]');
      await expect(gallery).toBeVisible();
      await expect(gallery.getByRole('searchbox')).toHaveCSS('color','rgb(17, 17, 17)');
    }
  });
}

for (const width of [1440,390]) test(`contract editor and client conversation at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await page.goto(`/admin?tab=contracts&contract=${CONTRACT_ID}`);
  await expect(page.getByText('Portrait Photography Services Agreement',{exact:true}).first()).toBeVisible();
  expect(await contrastFailures(page.locator('.admx'))).toEqual([]);
  await page.goto('/admin/conversation/501');
  await expect(page.locator('.conv-shell')).toBeVisible();
  expect(await contrastFailures(page.locator('.conv-shell'))).toEqual([]);
});

test("session search and its placeholder stay readable on a light surface", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/admin/sessions");
  const search = page.getByPlaceholder("Search clients or sessions…");
  await expect(search).toBeVisible();
  expect((await contrastOf(search, "::placeholder")).ratio).toBeGreaterThanOrEqual(4.5);
  expect((await contrastOf(search, undefined, "borderTopColor")).ratio).toBeGreaterThanOrEqual(3);
});

test("upcoming availability status labels meet normal text contrast", async ({page}) => {
  await page.goto("/availability");
  const labels = page.locator(".avail-upcoming button span:last-child");
  await expect(labels).toHaveCount(2);
  for (const label of await labels.all()) expect((await contrastOf(label)).ratio).toBeGreaterThanOrEqual(4.5);
});
