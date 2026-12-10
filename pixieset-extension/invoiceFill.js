// SoloXSnaps → PixiSet Autofill: writing a reviewed invoice draft into the
// Pixieset invoice editor. Every value is written with the element's native
// setter and bubbling input + change events, then the field is left: Pixieset
// only works out a line's amount, and saves it, when its field loses focus.

const INVOICE_SELECTORS = {
  itemName: 'input[placeholder*="Item name" i], input[name*="item_name" i], input[name*="itemName" i]',
  rowContainer: 'tr, [class*="line-item" i], [class*="lineitem" i], [class*="item-row" i], [class*="invoice-item" i], [class*="itemrow" i]',
  description: 'input[placeholder*="escription"], textarea[placeholder*="escription"], input[name*="description" i], textarea[name*="description" i]',
  // Pixieset's own fields carry no name or placeholder: the price is its currency input, the quantity its number input.
  quantity: 'input[placeholder*="Qty" i], input[placeholder*="Quantity" i], input[name*="quantity" i], input[name*="qty" i], input[type="number"]',
  price: 'input[class*="currency" i], input[placeholder*="0.00"], input[name*="price" i], input[name*="rate" i], input[name*="amount" i]',
  note: 'textarea[placeholder*="Thank you" i], textarea[placeholder*="note" i], textarea[name*="note" i], textarea[name*="message" i], textarea[name*="memo" i]',
  dueDate: 'input[placeholder*="Due" i], input[name*="due" i], input[aria-label*="Due" i]',
};

const ADD_ITEM_PATTERN = /add\s+(line\s+)?item|add\s+another\s+item|^\+\s*item/i;
const NEW_ROW_TIMEOUT_MS = 2500;

/** "2027-05-16" → "05/16/2027", the US form Pixieset's date fields take. */
function dueDateForPixieset(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? `${m[2]}/${m[3]}/${m[1]}` : null;
}

const TEXT_FIELDS = 'textarea, input, [contenteditable="true"]';
const DESCRIPTION_HINT = /descri|detail/i;
const ADD_DESCRIPTION_PATTERN = /^\+?\s*add\s+(a\s+)?description/i;
const MAX_ROW_CLIMB = 6;
const FIELD_SETTLE_MS = 150;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Pixieset saves a line each time one of its fields is left, and redraws the
// line from the answer: a value written while that save is in flight shows in
// its field and is lost from the invoice. So after each field the fill waits
// for the requests that leaving it started.
const SAVE_START_MS = 600; // a save starts at once: none seen by now means none was sent
const SAVE_QUIET_MS = 250; // nothing more for this long after the last one ended
const SAVE_LIMIT_MS = 3000;
const SAVES_KEPT = 60;
let pageRequests = null;

function watchPageRequests() {
  if (pageRequests || typeof PerformanceObserver !== "function") return;
  const seen = [];
  try {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (/xmlhttprequest|fetch/.test(entry.initiatorType)) seen.push({ start: entry.startTime, end: entry.startTime + entry.duration });
      }
      seen.splice(0, Math.max(0, seen.length - SAVES_KEPT));
    }).observe({ type: "resource" });
    pageRequests = seen;
  } catch (err) {
    console.error("SoloXSnaps: cannot watch Pixieset's saves; using fixed pauses", err);
  }
}

async function settleField() {
  const since = pageRequests ? performance.now() : 0;
  await pause(FIELD_SETTLE_MS);
  if (!pageRequests) return;
  while (performance.now() - since < SAVE_LIMIT_MS) {
    const mine = pageRequests.filter(request => request.start >= since - FIELD_SETTLE_MS);
    const waited = performance.now() - since;
    if (!mine.length && waited >= SAVE_START_MS) return;
    if (mine.length && performance.now() - Math.max(...mine.map(request => request.end)) >= SAVE_QUIET_MS) return;
    await pause(50);
  }
}
const NO_DESCRIPTION_FIELD = "description (no description field was found on the line item: paste it in by hand)";
const DESCRIPTION_NOT_KEPT = "description (Pixieset did not keep it: paste it in by hand)";

/**
 * The line item a name input belongs to: the nearest row-like ancestor, or
 * failing that the nearest ancestor that holds this item's price and no
 * other item's name.
 */
function invoiceRowOf(name, doc) {
  const known = name.closest(INVOICE_SELECTORS.rowContainer);
  if (known) return known;
  let el = name.parentElement;
  for (let depth = 0; el && el !== doc && depth < MAX_ROW_CLIMB; depth++, el = el.parentElement) {
    if (el.querySelectorAll(INVOICE_SELECTORS.itemName).length > 1) break;
    if (el.querySelector(INVOICE_SELECTORS.price)) return el;
  }
  return name.parentElement || doc;
}

function fieldHint(el) {
  const label = typeof el.getAttribute === "function" ? el.getAttribute("aria-label") : "";
  return [el.placeholder, el.name, el.id, el.className, label].map(v => (typeof v === "string" ? v : "")).join(" ");
}

function isEditableArea(el) {
  return el.tagName === "TEXTAREA" || el.isContentEditable === true;
}

/**
 * The item's description field. Pixieset's markup is not ours to rely on, so
 * after the known selectors this looks for any text field in the row that
 * calls itself a description, then for the row's one multi-line field.
 */
function findRowDescription(row, name) {
  const direct = row.querySelector(INVOICE_SELECTORS.description);
  if (direct && direct !== name) return direct;
  const fields = [...row.querySelectorAll(TEXT_FIELDS)].filter(el => el !== name);
  const hinted = fields.find(el => DESCRIPTION_HINT.test(fieldHint(el)));
  if (hinted) return hinted;
  const areas = fields.filter(isEditableArea);
  return areas.length === 1 ? areas[0] : null;
}

/** Each line item on the page, as its own set of inputs. */
function findInvoiceRows(doc = document) {
  return [...doc.querySelectorAll(INVOICE_SELECTORS.itemName)].map(name => {
    const row = invoiceRowOf(name, doc);
    return {
      row, name,
      description: findRowDescription(row, name),
      quantity: row.querySelector(INVOICE_SELECTORS.quantity),
      price: row.querySelector(INVOICE_SELECTORS.price),
    };
  });
}

/** A description kept behind an "Add description" control is opened first. */
async function revealRowDescription(item) {
  if (item.description) return item.description;
  const opener = [...item.row.querySelectorAll("button, a, [role='button']")]
    .find(el => ADD_DESCRIPTION_PATTERN.test(String(el.textContent || "").trim()) && !el.disabled);
  if (!opener) return null;
  opener.click();
  return waitFor(() => findRowDescription(item.row, item.name), NEW_ROW_TIMEOUT_MS);
}

// A single-line field cannot hold line breaks: the lines are kept, on one line.
function descriptionFor(el, text) {
  return el.tagName === "INPUT" ? text.split("\n").map(line => line.trim()).filter(Boolean).join(" · ") : text;
}

function readField(el) {
  const raw = el.isContentEditable === true ? (el.innerText ?? el.textContent) : el.value;
  return String(raw ?? "").replace(/\r\n?/g, "\n").trim();
}

// Typed in as the keyboard would: for a field whose page state ignored the direct write.
function typeIntoField(el, text) {
  if (typeof el.focus !== "function" || typeof document.execCommand !== "function") return;
  el.focus();
  document.execCommand("selectAll");
  document.execCommand("insertText", false, text);
}

function writeDescription(el, text) {
  if (el.isContentEditable === true) typeIntoField(el, text);
  else setNativeValue(el, text);
}

/**
 * Writes the description and checks that the page kept it. A field that
 * dropped the value is typed into once more; one that still does not hold
 * it is reported, never counted as filled.
 */
async function fillRowDescription(item, description) {
  const el = await revealRowDescription(item);
  if (!el) return NO_DESCRIPTION_FIELD;
  const text = descriptionFor(el, description);
  writeDescription(el, text);
  commitField(el);
  const kept = () => readField(el) === text.trim();
  await settleField();
  if (kept()) return null;
  typeIntoField(el, text);
  commitField(el);
  await settleField();
  return kept() ? null : DESCRIPTION_NOT_KEPT;
}

function findAddItemButton(doc = document) {
  return [...doc.querySelectorAll("button, a, [role='button']")]
    .find(b => ADD_ITEM_PATTERN.test(String(b.textContent || "").trim()) && !b.disabled) || null;
}

function waitFor(check, timeoutMs) {
  return new Promise(resolve => {
    const started = Date.now();
    const tick = () => {
      const result = check();
      if (result) return resolve(result);
      if (Date.now() - started >= timeoutMs) return resolve(null);
      setTimeout(tick, 100);
    };
    tick();
  });
}

// ── writing a field and checking the page kept it ────────────────────────────

// Leaving the field is what makes Pixieset register and save its value. A
// page whose window does not have focus gets no blur event from blur(), so
// when none was seen one is sent: without it the field shows the new value
// while the invoice keeps the old one.
function commitField(el) {
  let left = false;
  const seen = () => { left = true; };
  if (typeof el.addEventListener === "function") el.addEventListener("blur", seen);
  if (typeof el.blur === "function") el.blur();
  if (typeof el.removeEventListener === "function") el.removeEventListener("blur", seen);
  if (left) return;
  const Leave = typeof FocusEvent === "function" ? FocusEvent : Event;
  el.dispatchEvent(new Leave("blur"));
  el.dispatchEvent(new Leave("focusout", { bubbles: true }));
}

function writeNative(el, text) {
  if (typeof el.focus === "function") el.focus();
  setNativeValue(el, text);
}

// One key at a time, for an input mask that builds its value from keystrokes.
function writeKeyed(el, text) {
  if (typeof el.focus !== "function" || typeof document.execCommand !== "function") return;
  el.focus();
  document.execCommand("selectAll");
  document.execCommand("delete");
  for (const key of text) {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    document.execCommand("insertText", false, key);
    el.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  }
}

const WRITE_STRATEGIES = [["direct", writeNative], ["typed", typeIntoField], ["keyed", writeKeyed]];

/**
 * Writes a value, leaves the field and reads it back: a write only counts
 * when the page still holds the value afterwards. A field that already holds
 * it is left alone. Up to three ways of writing are tried, once each, and
 * every one that did not hold is put in the log for the validation report.
 */
async function writeVerified(el, text, same, log, label) {
  if (same(readField(el))) return true;
  for (const [how, write] of WRITE_STRATEGIES) {
    write(el, text);
    commitField(el);
    await settleField();
    if (same(readField(el))) return true;
    log.push(`${label}: ${how} write was not kept (the field reads "${readField(el).slice(0, 40)}")`);
  }
  return false;
}

const sameText = text => actual => actual.trim().toLowerCase() === String(text).trim().toLowerCase();

// A field can show a value the invoice never registered (Pixieset redraws a
// line from its own state after a save). Once the line shows the expected
// quantity and price, its own amount, where Pixieset shows one, must agree,
// or neither field counts as kept.
function lineRegistered(item, charge) {
  const amount = rowAmountCents(item);
  const quantity = item.quantity ? Number(readField(item.quantity)) : charge.quantity;
  if (amount === null || charge.unitCents === null || rowPriceCents(item) !== charge.unitCents || quantity !== charge.quantity) return true;
  return amount === charge.unitCents * charge.quantity;
}

const priceRegistered = (item, charge) => actual => centsFromMoneyText(actual) === charge.unitCents && lineRegistered(item, charge);
const quantityRegistered = (item, charge) => actual => Number(actual) === Number(charge.quantity) && lineRegistered(item, charge);

// ── which row is which charge ────────────────────────────────────────────────

// The rows this extension filled, by their name input: a second fill updates
// the same rows instead of adding the charges again.
const FILLED_ROWS = new WeakMap();
const CHARGE_FIELDS = ["name", "description", "quantity", "price"];

function rowPriceCents(item) {
  return item.price ? centsFromMoneyText(readField(item.price)) : null;
}

function rowIsBlank(item) {
  return !readField(item.name) && !rowPriceCents(item);
}

/**
 * Matches each charge to the row that already carries it: a row this
 * extension filled for it, then a row with its name, then (for the package)
 * the first row while that row has no price, then any blank row. Rows left
 * over that are not blank were made by hand: they are reported, never
 * changed or removed.
 */
function assignInvoiceRows(doc, charges) {
  const rows = findInvoiceRows(doc);
  const free = new Set(rows);
  const assigned = new Map();
  const take = (charge, pick) => {
    if (assigned.has(charge.key)) return;
    const item = [...free].find(pick);
    if (item) { assigned.set(charge.key, item); free.delete(item); }
  };
  for (const charge of charges) take(charge, item => FILLED_ROWS.get(item.name) === charge.key);
  for (const charge of charges) take(charge, item => !FILLED_ROWS.has(item.name) && sameText(charge.name)(readField(item.name)));
  const session = charges.find(charge => charge.key === SESSION_CHARGE_KEY);
  if (session) take(session, item => item === rows[0] && !FILLED_ROWS.has(item.name) && !rowPriceCents(item));
  for (const charge of charges) take(charge, item => !FILLED_ROWS.has(item.name) && rowIsBlank(item));
  return { assigned, unexpected: [...free].filter(item => !rowIsBlank(item)) };
}

/** The row for a charge: the one it already has, or one Add Item creates. */
async function rowForCharge(doc, charge, charges) {
  const existing = assignInvoiceRows(doc, charges).assigned.get(charge.key);
  if (existing) return existing;
  const button = findAddItemButton(doc);
  if (!button) return null;
  const before = findInvoiceRows(doc).length;
  button.click();
  const added = await waitFor(() => { const rows = findInvoiceRows(doc); return rows.length > before ? rows[rows.length - 1] : null; }, NEW_ROW_TIMEOUT_MS);
  // Pixieset creates the new line on its server first: writing before that answer would be lost.
  await settleField();
  return added;
}

// ── filling ──────────────────────────────────────────────────────────────────

// Writes one plain field and records whether the page kept it.
async function putField(run, el, text, same, label) {
  if (await writeVerified(el, text, same, run.log, label)) run.filled++;
  else run.skipped.push(`${label} (Pixieset did not keep it: enter it by hand)`);
}

// Fills the fields of one line item that `wants` asks for.
async function fillChargeRow(item, charge, wants, run) {
  FILLED_ROWS.set(item.name, charge.key);
  const id = field => `${charge.key}.${field}`;
  const label = charge.label.toLowerCase();
  if (wants(id("name"))) await putField(run, item.name, charge.name, sameText(charge.name), `${label} name`);
  if (charge.description && wants(id("description"))) {
    const problem = await fillRowDescription(item, charge.description);
    if (problem) run.skipped.push(problem); else run.filled++;
  }
  if (item.quantity && wants(id("quantity"))) await putField(run, item.quantity, String(charge.quantity), quantityRegistered(item, charge), `${label} quantity`);
  // No confirmed price (null) leaves Pixieset's price field exactly as it is.
  if (charge.unitCents === null || !wants(id("price"))) return;
  if (!item.price) { run.skipped.push(`${label} price (no price field was found on the line item)`); return; }
  if (await writeVerified(item.price, moneyFieldText(charge.unitCents), priceRegistered(item, charge), run.log, `${label} price`)) run.filled++;
  else run.skipped.push(`${label} price (Pixieset did not keep it: enter ${fmtCents(charge.unitCents)} by hand)`);
}

async function fillInvoiceFooter(draft, doc, wants, run) {
  if (wants("note")) {
    const note = doc.querySelector(INVOICE_SELECTORS.note);
    if (note) await putField(run, note, draft.note, sameText(draft.note), "note"); else run.skipped.push("note");
  }
  const due = dueDateForPixieset(draft.dueDate);
  if (!due || !wants("dueDate")) return;
  const dueInput = doc.querySelector(INVOICE_SELECTORS.dueDate);
  if (dueInput) await putField(run, dueInput, due, sameText(due), "due date");
  else run.skipped.push(`due date (Pixieset's date picker is not filled by Autofill: choose ${due} under Payment Due)`);
}

/**
 * Fills the invoice editor from a draft the user has reviewed: one line item
 * per charge, each matched to the row it already has so a second fill adds
 * nothing twice. `only` limits the fill to the named fields (a retry of what
 * failed); everything else on the page is left alone. Returns how many
 * fields the page kept, what it did not, and a log of writes that failed.
 */
async function fillInvoiceFromDraft(draft, doc = document, only = null) {
  const run = { filled: 0, skipped: [], log: [] };
  watchPageRequests();
  if (!findInvoiceRows(doc).length) return { ...run, skipped: ["line items"] };
  const wants = id => !only || only.has(id);
  const charges = invoiceCharges(draft);
  for (const charge of charges) {
    if (only && !CHARGE_FIELDS.some(field => only.has(`${charge.key}.${field}`))) continue;
    const item = await rowForCharge(doc, charge, charges);
    if (item) await fillChargeRow(item, charge, wants, run);
    else run.skipped.push(`${charge.label.toLowerCase()} row (no Add Item control found)`);
  }
  if (draft.pricing.baseCents === null) run.skipped.push("price (not confirmed: enter it in the panel, or in Pixieset)");
  await fillInvoiceFooter(draft, doc, wants, run);
  return run;
}
