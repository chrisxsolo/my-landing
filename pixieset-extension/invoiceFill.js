// SoloXSnaps → PixiSet Autofill: writing a reviewed invoice draft into the
// Pixieset invoice editor. Every value goes through setNativeValue, which
// uses the element's native setter and fires bubbling input + change events
// so Pixieset's React state picks it up.

const INVOICE_SELECTORS = {
  itemName: 'input[placeholder*="Item name" i], input[name*="item_name" i], input[name*="itemName" i]',
  rowContainer: 'tr, [class*="line-item" i], [class*="lineitem" i], [class*="item-row" i], [class*="invoice-item" i], [class*="itemrow" i]',
  description: 'input[placeholder*="escription"], textarea[placeholder*="escription"], input[name*="description" i], textarea[name*="description" i]',
  quantity: 'input[placeholder*="Qty" i], input[placeholder*="Quantity" i], input[name*="quantity" i], input[name*="qty" i]',
  price: 'input[placeholder*="0.00"], input[name*="price" i], input[name*="rate" i], input[name*="amount" i]',
  note: 'textarea[placeholder*="Thank you" i], textarea[placeholder*="note" i], textarea[name*="note" i], textarea[name*="message" i], textarea[name*="memo" i]',
  dueDate: 'input[placeholder*="Due" i], input[name*="due" i], input[aria-label*="Due" i]',
};

const ADD_ITEM_PATTERN = /add\s+(line\s+)?item|add\s+another\s+item|^\+\s*item/i;
const TRAVEL_ITEM_NAME = "Travel Fee";
const NEW_ROW_TIMEOUT_MS = 2500;

function dollarsFromCents(cents) {
  return (Number(cents) / 100).toFixed(2);
}

/** "2027-05-16" → "05/16/2027", the US form Pixieset's date fields take. */
function dueDateForPixieset(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? `${m[2]}/${m[3]}/${m[1]}` : null;
}

const TEXT_FIELDS = 'textarea, input, [contenteditable="true"]';
const DESCRIPTION_HINT = /descri|detail/i;
const ADD_DESCRIPTION_PATTERN = /^\+?\s*add\s+(a\s+)?description/i;
const MAX_ROW_CLIMB = 6;
const DESCRIPTION_SETTLE_MS = 250;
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
  const kept = () => readField(el) === text.trim();
  await new Promise(resolve => setTimeout(resolve, DESCRIPTION_SETTLE_MS));
  if (kept()) return null;
  typeIntoField(el, text);
  await new Promise(resolve => setTimeout(resolve, DESCRIPTION_SETTLE_MS));
  return kept() ? null : DESCRIPTION_NOT_KEPT;
}

function findAddItemButton(doc = document) {
  return [...doc.querySelectorAll("button, a[role='button'], [role='button']")]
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

// Fills one line item. `problem` says what became of the description when it could not be written.
async function fillRow(row, { name, description, quantity, priceCents }) {
  let filled = 0, problem = null;
  if (row.name) { setNativeValue(row.name, name); filled++; }
  if (description) {
    problem = await fillRowDescription(row, description);
    if (!problem) filled++;
  }
  if (row.quantity) { setNativeValue(row.quantity, String(quantity)); filled++; }
  // No confirmed price (null) leaves Pixieset's price field exactly as it is.
  if (row.price && priceCents !== null) { setNativeValue(row.price, dollarsFromCents(priceCents)); filled++; }
  return { filled, problem };
}

/** The second row for a travel fee: an existing blank one, or one Add Item creates. */
async function ensureSecondRow(doc) {
  const rows = findInvoiceRows(doc);
  if (rows[1]) return rows[1];
  const button = findAddItemButton(doc);
  if (!button) return null;
  button.click();
  return waitFor(() => findInvoiceRows(doc)[1] || null, NEW_ROW_TIMEOUT_MS);
}

/**
 * Fills the invoice editor from a draft the user has reviewed. Returns what
 * was filled and anything the page did not offer a field for.
 */
async function fillInvoiceFromDraft(draft, doc = document) {
  const skipped = [];
  let filled = 0;
  const rows = findInvoiceRows(doc);
  if (!rows[0]) return { filled, skipped: ["line items"] };

  const session = await fillRow(rows[0], {
    name: draft.session.itemName, description: draft.session.description,
    quantity: draft.session.quantity, priceCents: draft.pricing.baseCents,
  });
  filled += session.filled;
  if (session.problem) skipped.push(session.problem);
  if (draft.pricing.baseCents === null) skipped.push("price (not confirmed: enter it in the panel, or in Pixieset)");

  const travel = draft.pricing.travel;
  if (travel.kind === "verified" && travel.amountCents > 0) {
    const second = await ensureSecondRow(doc);
    if (second) {
      const fee = await fillRow(second, {
        name: TRAVEL_ITEM_NAME, description: travel.place ? `Travel to ${travel.place}` : null,
        quantity: 1, priceCents: travel.amountCents,
      });
      filled += fee.filled;
    } else {
      skipped.push("travel fee row (no Add Item control found)");
    }
  }

  const note = doc.querySelector(INVOICE_SELECTORS.note);
  if (note) { setNativeValue(note, draft.note); filled++; } else skipped.push("note");

  const due = dueDateForPixieset(draft.dueDate);
  if (due) {
    const dueInput = doc.querySelector(INVOICE_SELECTORS.dueDate);
    if (dueInput) { setNativeValue(dueInput, due); filled++; } else skipped.push("due date");
  }

  return { filled, skipped };
}
