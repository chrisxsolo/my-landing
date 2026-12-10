// The invoice fill and its financial reconciliation, in a real DOM: the
// actual content scripts run in jsdom against a stand-in invoice editor whose
// price fields can be made to behave like a controlled input (keeps only what
// is typed) or to drop every write. The stand-in is not Pixieset: it proves
// the extension reports what the page holds, never what it tried to write.
// Every client and invoice here is synthetic.

import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
// @ts-expect-error jsdom ships no type declarations; only its documented JSDOM API is used here.
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../pixieset-extension");
const manifest = JSON.parse(readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
const SCRIPTS: string[] = manifest.content_scripts[0].js;
const SLOW = 30_000;

type PriceMode = "plain" | "typedOnly" | "dead" | "missing" | "displayOnly";
interface AddOn { key: string; label: string; quantity: number; unitCents: number }

const CLIENT = { name: "Jordan Example", email: "jordan@example.test" };
const DESCRIPTION = "30-minute engagement photography session.\nLocation: Pier 7, San Francisco";
const NOTE = "Thank you, Jordan. The retainer holds your date.";

function draft(packageCents: number | null, travelCents = 0, addOns: AddOn[] = []) {
  const addOnCents = addOns.reduce((sum, line) => sum + line.quantity * line.unitCents, 0);
  const totalCents = packageCents === null ? null : packageCents + addOnCents + travelCents;
  return {
    client: CLIENT, note: NOTE, dueDate: "2026-12-17",
    session: { itemName: "Engagement Mini Session", description: DESCRIPTION, quantity: 1 },
    pricing: {
      baseCents: packageCents === null ? null : packageCents + addOnCents, packageCents, addOns, addOnCents,
      travel: travelCents ? { kind: "verified", amountCents: travelCents, place: "Berkeley" } : { kind: "none", amountCents: 0 },
      totalCents, retainerPercent: 50,
      depositCents: totalCents === null ? null : Math.round(totalCents / 2), remainingCents: totalCents === null ? null : totalCents - Math.round(totalCents / 2),
    },
  };
}

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

/** A stand-in invoice editor with its own state: what it shows is what it registered. */
function openEditor(mode: PriceMode = "plain", addRowDelayMs = 0, windowFocused = true) {
  const dom = new JSDOM(
    `<body><h2>Invoice for ${CLIENT.name}</h2><table><tbody id="rows"></tbody></table><button id="add">Add Item</button>`
    + `<div><span>Subtotal</span><span id="subtotal">$0.00</span></div><div><span>Total</span><span id="total">$0.00</span></div>`
    + `<input placeholder="Due date"><textarea placeholder="Add a note"></textarea>`
    + `<div id="sxs-panel"><div id="sxs-validation"></div></div></body>`,
    { url: "https://studio.pixieset.com/invoices/123", runScripts: "outside-only" },
  );
  const win = dom.window as unknown as Record<string, unknown> & { document: Document };
  const doc = win.document;
  const state = { mode, selectAll: false, copied: "", staleQuantity: false };
  const registered = new WeakMap<Element, string>();
  const priceWrites = new WeakMap<Element, number>();

  const recalc = () => {
    let sum = 0;
    for (const row of doc.querySelectorAll("#rows tr")) {
      const price = row.querySelector('[placeholder="0.00"]');
      const cents = Math.round(Number(price ? registered.get(price) ?? 0 : 0) * 100) * Number(registered.get(row.querySelector('[placeholder="Qty"]')!) || 0);
      row.querySelector(".amount")!.textContent = money(cents);
      sum += cents;
    }
    doc.querySelector("#subtotal")!.textContent = money(sum);
    doc.querySelector("#total")!.textContent = money(sum);
  };
  const addRow = () => {
    const row = doc.createElement("tr");
    row.innerHTML = `<td><input placeholder="Item name"><textarea placeholder="Description"></textarea></td><td><input placeholder="Qty" value="1"></td>`
      + `<td>${state.mode === "missing" ? "" : '<input placeholder="0.00">'}</td><td><span class="amount">$0.00</span></td>`;
    doc.querySelector("#rows")!.append(row);
    const quantity = row.querySelector('[placeholder="Qty"]') as HTMLInputElement;
    registered.set(quantity, "1");
    // The field always shows what was typed; a line being saved keeps its old quantity once.
    quantity.addEventListener("blur", () => {
      if (state.staleQuantity && quantity.value !== "1") state.staleQuantity = false;
      else registered.set(quantity, quantity.value);
      recalc();
    });
    const price = row.querySelector('[placeholder="0.00"]') as HTMLInputElement | null;
    if (!price) return row;
    // A plain field registers whatever it is given; the others keep only what the page itself accepted.
    // As in Pixieset: typing changes what the field shows, and the invoice takes the value when the field is left.
    let pending: string | null = null;
    price.addEventListener("input", (event) => {
      priceWrites.set(price, (priceWrites.get(price) ?? 0) + 1);
      if (state.mode === "plain" || (state.mode === "typedOnly" && (event as Event & { typed?: boolean }).typed)) pending = price.value;
    });
    price.addEventListener("blur", () => {
      if (pending !== null) registered.set(price, pending);
      pending = null;
      if (state.mode !== "plain" && state.mode !== "displayOnly") price.value = registered.get(price) ?? "";
      recalc();
    });
    // A window without focus: blur() moves nothing and fires no event.
    if (!windowFocused) price.blur = () => {};
    return row;
  };
  addRow();
  doc.querySelector("#add")!.addEventListener("click", () => (addRowDelayMs ? setTimeout(addRow, addRowDelayMs) : addRow()));

  // jsdom has no execCommand: this one types into the focused field as a keyboard would.
  (doc as unknown as Record<string, unknown>).execCommand = (command: string, _ui: boolean, text = "") => {
    const el = doc.activeElement as HTMLInputElement | null;
    if (!el) return false;
    if (command === "selectAll") { state.selectAll = true; return true; }
    el.value = command === "delete" ? "" : (state.selectAll ? "" : el.value) + text;
    state.selectAll = false;
    el.dispatchEvent(Object.assign(new dom.window.Event("input", { bubbles: true }), { typed: true }));
    return true;
  };
  Object.defineProperty(dom.window.navigator, "clipboard", { value: { writeText: async (text: string) => { state.copied = text; } } });
  win.chrome = { runtime: { id: "test", getManifest: () => manifest }, storage: { local: { get: (_: string, cb: (items: object) => void) => cb({}), set: (_: object, cb?: () => void) => cb?.() } } };
  win.fetch = async () => ({ ok: true, status: 200, json: async () => [] });

  const context = dom.getInternalVMContext();
  for (const file of SCRIPTS) new vm.Script(readFileSync(path.join(ROOT, file), "utf8"), { filename: file }).runInContext(context);
  const call = <T>(code: string, expected?: unknown): T => { win.__expected = expected; return vm.runInContext(code, context) as T; };
  const rows = () => [...doc.querySelectorAll("#rows tr")].map((row) => ({
    name: (row.querySelector('[placeholder="Item name"]') as HTMLInputElement).value,
    description: (row.querySelector("textarea") as HTMLTextAreaElement).value,
    quantity: (row.querySelector('[placeholder="Qty"]') as HTMLInputElement).value,
    price: (row.querySelector('[placeholder="0.00"]') as HTMLInputElement | null)?.value ?? null,
    amount: row.querySelector(".amount")!.textContent,
  }));
  const priceInput = (index: number) => doc.querySelectorAll("#rows tr")[index].querySelector('[placeholder="0.00"]') as HTMLInputElement;
  return {
    doc, state, rows, addRow, priceInput,
    staleQuantityOnce() { state.staleQuantity = true; },
    total: () => doc.querySelector("#total")!.textContent,
    panel: () => doc.querySelector("#sxs-validation")!.textContent ?? "",
    priceWrites: (index: number) => priceWrites.get(priceInput(index)) ?? 0,
    fill: (expected: unknown) => call<Promise<Fill>>("fillInvoiceFromDraft(__expected, document)", expected),
    reconcile: (expected: unknown) => call<Result>("reconcileInvoice(__expected, document)", expected),
    begin: (expected: unknown) => { win.__reviewed = expected; call<void>("beginInvoiceValidation(() => __reviewed)"); },
    fillAndValidate: () => call<Promise<{ run: Fill; result: Result }>>("fillAndValidateInvoice()"),
    completion: (result: Result) => call<string>("invoiceCompletionStatus(__expected)", result),
    click: (id: string) => (doc.querySelector(`#${id}`) as HTMLElement).click(),
    /** A person typing a new value into a field of the page. */
    typeByHand(el: HTMLInputElement, value: string) {
      el.value = value;
      el.dispatchEvent(Object.assign(new dom.window.Event("input", { bubbles: true }), { typed: true }));
      el.dispatchEvent(new dom.window.Event("blur"));
    },
    wait: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

interface Fill { filled: number; skipped: string[]; log: string[] }
interface Check { id: string; label: string; expected: unknown; actual: unknown; status: string }
interface Result { state: string; checks: Check[]; total: Check; unexpected: { name: string; unitCents: number | null }[]; discrepancyCents: number | null; totalSource: string }
const statusOf = (result: Result, id: string) => result.checks.find((c) => c.id === id)?.status;

const SECOND_LOCATION: AddOn = { key: "extraLocation", label: "Additional nearby location", quantity: 1, unitCents: 12500 };

describe("the fill writes each charge as its own line and the page's own values are read back", () => {
  it("Engagement Mini, $350: price, line amount and Pixieset's total all verified", async () => {
    const page = openEditor();
    const expected = draft(35000);
    const run = await page.fill(expected);
    expect(run.skipped).toEqual([]);
    expect(page.rows()).toEqual([{ name: "Engagement Mini Session", description: DESCRIPTION, quantity: "1", price: "350.00", amount: "$350.00" }]);
    expect(page.total()).toBe("$350.00");
    const result = page.reconcile(expected);
    expect(result).toMatchObject({ state: "verified", discrepancyCents: 0, totalSource: "Pixieset's total", total: { expected: 35000, actual: 35000, status: "verified" } });
    expect(statusOf(result, "session.amount")).toBe("verified");
    expect(page.completion(result)).toBe("Autofill complete. Financial validation passed.");
  }, SLOW);

  it("Mini with a $50 travel fee: two lines, $400, and the travel fee is never folded into the package", async () => {
    const page = openEditor();
    const expected = draft(35000, 5000);
    await page.fill(expected);
    expect(page.rows().map((row) => [row.name, row.price])).toEqual([["Engagement Mini Session", "350.00"], ["Travel Fee", "50.00"]]);
    expect(page.rows()[1].description).toBe("Travel to Berkeley");
    expect(page.reconcile(expected)).toMatchObject({ state: "verified", total: { expected: 40000, actual: 40000 } });
  }, SLOW);

  it("an additional location, a quantity of two and odd cents each keep their own line", async () => {
    const page = openEditor("plain", 250); // the new row renders a moment after Add Item
    const outfits: AddOn = { key: "extraOutfit", label: "Additional outfit", quantity: 2, unitCents: 7550 };
    const expected = draft(35000, 4525, [SECOND_LOCATION, outfits]);
    await page.fill(expected);
    expect(page.rows().map((row) => [row.name, row.quantity, row.price, row.amount])).toEqual([
      ["Engagement Mini Session", "1", "350.00", "$350.00"],
      ["Additional nearby location", "1", "125.00", "$125.00"],
      ["Additional outfit", "2", "75.50", "$151.00"],
      ["Travel Fee", "1", "45.25", "$45.25"],
    ]);
    expect(page.total()).toBe("$671.25");
    expect(page.reconcile(expected)).toMatchObject({ state: "verified", total: { expected: 67125, actual: 67125 } });
  }, SLOW);

  it("a second fill changes nothing and adds no row", async () => {
    const page = openEditor();
    const expected = draft(35000, 5000, [SECOND_LOCATION]);
    await page.fill(expected);
    const before = page.rows();
    const writes = [0, 1, 2].map(page.priceWrites);
    const again = await page.fill(expected);
    expect(page.rows()).toEqual(before);
    expect([0, 1, 2].map(page.priceWrites)).toEqual(writes);
    expect(again.skipped).toEqual([]);
  }, SLOW);
});

describe("a price the page did not register is never reported as filled", () => {
  it("the reported bug: every write to the price is dropped, the line stays at $0.00, and the result is red", async () => {
    const page = openEditor("dead");
    page.begin(draft(35000));
    const { run, result } = await page.fillAndValidate();
    expect(page.rows()[0]).toMatchObject({ name: "Engagement Mini Session", price: "", amount: "$0.00" });
    expect(run.skipped).toEqual(["base package price (Pixieset did not keep it: enter $350.00 by hand)"]);
    // Three ways of writing, then one second pass of the same three, and no more.
    const attempts = ["base package price: direct write was not kept", "base package price: typed write was not kept", "base package price: keyed write was not kept"];
    expect(run.log.map((line) => line.replace(/ \(the field reads.*$/, ""))).toEqual([...attempts, ...attempts]);
    expect(result).toMatchObject({ state: "failed", discrepancyCents: 35000, total: { expected: 35000, actual: 0, status: "failed" } });
    expect(statusOf(result, "session.name")).toBe("verified");
    expect(page.completion(result)).toBe("Autofill incomplete. Financial discrepancy detected.");
    expect(page.panel()).toMatch(/Invoice Validation — Validation Failed/);
    expect(page.panel()).toMatch(/does not match the expected invoice/);
    expect(page.panel()).not.toMatch(/Invoice Validation — Verified/);
  }, SLOW);

  it("found live: in a window without focus blur() fires nothing, so the fill sends the blur that registers the price", async () => {
    const page = openEditor("plain", 0, false);
    const expected = draft(35000, 4525);
    const run = await page.fill(expected);
    expect(run).toMatchObject({ skipped: [], log: [] });
    expect(page.rows().map((row) => [row.price, row.amount])).toEqual([["350.00", "$350.00"], ["45.25", "$45.25"]]);
    expect(page.total()).toBe("$395.25");
    expect(page.reconcile(expected).state).toBe("verified");
  }, SLOW);

  it("found live: a field that shows the price while the line stays at $0.00 is not counted as filled", async () => {
    const page = openEditor("displayOnly");
    const expected = draft(35000);
    const run = await page.fill(expected);
    expect(page.rows()[0]).toMatchObject({ price: "350.00", amount: "$0.00" });
    expect(run.skipped).toEqual(["base package price (Pixieset did not keep it: enter $350.00 by hand)"]);
    const result = page.reconcile(expected);
    expect([statusOf(result, "session.price"), statusOf(result, "session.amount"), result.total.status, result.state]).toEqual(["verified", "failed", "failed", "failed"]);
  }, SLOW);

  it("found live: a quantity the page redrew from stale state is written again in one second pass", async () => {
    const page = openEditor();
    page.begin(draft(35000, 0, [{ key: "extraOutfit", label: "Additional outfit", quantity: 2, unitCents: 7500 }]));
    page.staleQuantityOnce();
    const { run, result } = await page.fillAndValidate();
    expect(page.rows()[1]).toMatchObject({ quantity: "2", price: "75.00", amount: "$150.00" });
    expect(run.skipped).toEqual([]);
    expect(result).toMatchObject({ state: "verified", total: { expected: 50000, actual: 50000 } });
  }, SLOW);

  it("a controlled field that ignores a direct write is typed into, and only then counted", async () => {
    const page = openEditor("typedOnly");
    const expected = draft(35000);
    const run = await page.fill(expected);
    expect(run.skipped).toEqual([]);
    expect(run.log).toHaveLength(1);
    expect(run.log[0]).toMatch(/^base package price: direct write was not kept/);
    expect(page.rows()[0]).toMatchObject({ price: "350.00", amount: "$350.00" });
    expect(page.reconcile(expected).state).toBe("verified");
  }, SLOW);

  it("a line with no price field is reported and fails, even though everything else filled", async () => {
    const page = openEditor("missing");
    const expected = draft(35000);
    const run = await page.fill(expected);
    expect(run.skipped).toEqual(["base package price (no price field was found on the line item)"]);
    const result = page.reconcile(expected);
    expect(statusOf(result, "session.price")).toBe("unverified");
    expect(result).toMatchObject({ state: "failed", total: { actual: 0, status: "failed" } });
  }, SLOW);

  it("an unconfirmed price is not invented: the price field is left alone and nothing is green", async () => {
    const page = openEditor();
    const expected = draft(null);
    const run = await page.fill(expected);
    expect(page.rows()[0]).toMatchObject({ name: "Engagement Mini Session", price: "" });
    expect(page.priceWrites(0)).toBe(0);
    expect(run.skipped).toEqual(["price (not confirmed: enter it in the panel, or in Pixieset)"]);
    expect(page.reconcile(expected).state).toBe("partial");
  }, SLOW);
});

describe("reconciliation compares line by line, in cents", () => {
  it("two wrong lines that add up to the right total still fail", async () => {
    const page = openEditor();
    const expected = draft(35000, 5000);
    await page.fill(expected);
    page.typeByHand(page.priceInput(0), "300.00");
    page.typeByHand(page.priceInput(1), "100.00");
    expect(page.total()).toBe("$400.00");
    const result = page.reconcile(expected);
    expect(result).toMatchObject({ state: "failed", discrepancyCents: 0, total: { status: "verified" } });
    expect([statusOf(result, "session.price"), statusOf(result, "travel.price")]).toEqual(["failed", "failed"]);
  }, SLOW);

  it("a line made by hand is flagged and left exactly as it was", async () => {
    const page = openEditor();
    await page.fill(draft(35000));
    const manual = page.addRow();
    page.typeByHand(manual.querySelector('[placeholder="Item name"]') as HTMLInputElement, "Prints");
    page.typeByHand(manual.querySelector('[placeholder="0.00"]') as HTMLInputElement, "40.00");
    await page.fill(draft(35000));
    expect(page.rows().map((row) => [row.name, row.price])).toEqual([["Engagement Mini Session", "350.00"], ["Prints", "40.00"]]);
    const result = page.reconcile(draft(35000));
    expect(result).toMatchObject({ state: "failed", discrepancyCents: -4000, unexpected: [{ name: "Prints", unitCents: 4000 }] });
  }, SLOW);

  it("a missing charge fails even when nothing else is wrong", async () => {
    const page = openEditor();
    await page.fill(draft(35000));
    const result = page.reconcile(draft(35000, 5000));
    expect(statusOf(result, "travel.price")).toBe("failed");
    expect(result).toMatchObject({ state: "failed", discrepancyCents: 5000 });
  }, SLOW);
});

describe("Pixieset's due date is a date picker, so it is read, not written", () => {
  it("reports the date Pixieset shows, says to choose it by hand, and passes once it matches", async () => {
    const page = openEditor();
    page.doc.querySelector('[placeholder="Due date"]')!.outerHTML =
      '<div class="input-date"><label class="input-date__label">Payment Due</label><div><button type="button"><div><span id="due">Jan 8, 2027</span><div><span>Within 30 days</span></div></div></button></div></div>';
    const expected = draft(35000);
    const run = await page.fill(expected);
    expect(run.skipped).toEqual(["due date (Pixieset's date picker is not filled by Autofill: choose 12/17/2026 under Payment Due)"]);
    const before = page.reconcile(expected);
    expect(before.checks.find((c) => c.id === "dueDate")).toMatchObject({ expected: "12/17/2026", actual: "01/08/2027", status: "failed" });
    expect(before.state).toBe("partial"); // the money is right; the date still needs a person
    page.doc.querySelector("#due")!.textContent = "Dec 17, 2026";
    expect(page.reconcile(expected).state).toBe("verified");
  }, SLOW);
});

describe("the validation section", () => {
  it("starts grey, and Revalidate only reads", async () => {
    const page = openEditor();
    page.begin(draft(35000));
    expect(page.panel()).toMatch(/Invoice Validation — Not Verified/);
    await page.fillAndValidate();
    expect(page.panel()).toMatch(/Invoice Validation — Verified/);
    page.typeByHand(page.priceInput(0), "300.00");
    const writes = page.priceWrites(0);
    page.click("sxs-val-recheck");
    expect(page.priceWrites(0)).toBe(writes);
    expect(page.rows()[0].price).toBe("300.00");
    expect(page.panel()).toMatch(/Invoice Validation — Validation Failed/);
    expect(page.panel()).toMatch(/Nothing was changed/);
  }, SLOW);

  it("withdraws a verification by itself when a price is changed afterwards", async () => {
    const page = openEditor();
    page.begin(draft(35000));
    await page.fillAndValidate();
    expect(page.panel()).toMatch(/— Verified/);
    page.typeByHand(page.priceInput(0), "35.00");
    await page.wait(1000);
    expect(page.panel()).toMatch(/Invoice Validation — Validation Failed/);
    expect(page.panel()).toMatch(/changed after it was checked/);
    page.typeByHand(page.priceInput(0), "350.00"); // corrected by hand
    await page.wait(1000);
    expect(page.panel()).toMatch(/Invoice Validation — Verified/);
  }, SLOW);

  it("Retry failed fields writes the failed price and leaves the fields that held alone", async () => {
    const page = openEditor("dead");
    page.begin(draft(35000, 5000));
    await page.fillAndValidate();
    expect(page.panel()).toMatch(/Validation Failed/);
    const names = page.rows().map((row) => row.name);
    let nameWrites = 0;
    page.doc.querySelector('[placeholder="Item name"]')!.addEventListener("input", () => nameWrites++);
    page.state.mode = "plain"; // the editor is now accepting input
    page.click("sxs-val-retry");
    await page.wait(1500);
    expect(page.rows().map((row) => [row.name, row.price])).toEqual([[names[0], "350.00"], [names[1], "50.00"]]);
    expect(nameWrites).toBe(0);
    expect(page.panel()).toMatch(/Invoice Validation — Verified/);
    expect(page.panel()).toMatch(/Retried 4 fields; everything else was left as it was/);
  }, SLOW);

  it("copies a report of amounts and statuses, with the version and without the client or their words", async () => {
    const page = openEditor("dead");
    page.begin(draft(35000));
    await page.fillAndValidate();
    page.click("sxs-val-copy");
    await page.wait(20);
    const report = page.state.copied;
    expect(report).toContain(`SoloXSnaps Autofill v${manifest.version}: invoice validation`);
    expect(report).toContain("State: Validation Failed");
    expect(report).toContain("Base package: price: expected $350.00, actual — (Unverified)");
    expect(report).toContain("Invoice total: expected $350.00, actual $0.00 (Failed)");
    expect(report).toContain("Discrepancy (expected minus actual): $350.00");
    expect(report).toContain("keyed write was not kept");
    for (const secret of [CLIENT.name, CLIENT.email, "Jordan", "Pier 7", NOTE]) expect(report).not.toContain(secret);
  }, SLOW);
});
