// SoloXSnaps → PixiSet Autofill: reconciling the invoice. The server worked
// out what the invoice should say, the fill wrote it, and Pixieset holds
// what was actually registered. This file reads Pixieset's own fields and
// totals back and compares them with the reviewed draft, in integer cents.
// It writes nothing. A value that cannot be read is "unverified", never a
// pass.

const VALIDATION_STATES = {
  none: "Not Verified",
  verified: "Verified",
  partial: "Partial Validation",
  failed: "Validation Failed",
};

const PANEL_ID = "sxs-panel";
const MONEY_TEXT = /^-?\$?\s?\d[\d,]*\.\d{2}$/;
const TOTAL_LABELS = [
  ["totalCents", /^(invoice\s+|grand\s+)?total(\s+due)?:?$/i],
  ["subtotalCents", /^sub[\s-]?total:?$/i],
];

function outsidePanel(el) {
  return !(typeof el.closest === "function" && el.closest(`#${PANEL_ID}`));
}

// The page's own leaf text, panel excluded: what Pixieset shows, not what we said.
function pageLeaves(doc) {
  return [...doc.querySelectorAll("span, div, td, th, dd, dt, p, strong, b, label, h1, h2, h3, h4, h5, h6")]
    .filter(el => el.children.length === 0 && outsidePanel(el) && String(el.textContent || "").trim());
}

const leafText = el => String(el.textContent || "").replace(/\s+/g, " ").trim();

// The amount shown beside a label: in the next element, or the last amount in the label's own row.
function amountBeside(label) {
  const next = label.nextElementSibling;
  if (next && MONEY_TEXT.test(leafText(next))) return centsFromMoneyText(leafText(next));
  const parent = label.parentElement;
  if (!parent) return null;
  const amounts = [...parent.querySelectorAll("*")].filter(el => el !== label && el.children.length === 0 && MONEY_TEXT.test(leafText(el)));
  const beside = amounts.length ? amounts : parent.nextElementSibling && MONEY_TEXT.test(leafText(parent.nextElementSibling)) ? [parent.nextElementSibling] : [];
  return beside.length ? centsFromMoneyText(leafText(beside[beside.length - 1])) : null;
}

/** The totals Pixieset itself displays; null for any it does not show where this can find it. */
function readPageTotals(doc) {
  const totals = { totalCents: null, subtotalCents: null };
  for (const leaf of pageLeaves(doc)) {
    for (const [key, pattern] of TOTAL_LABELS) {
      if (totals[key] === null && pattern.test(leafText(leaf))) totals[key] = amountBeside(leaf);
    }
  }
  return totals;
}

// The line amount Pixieset shows on a row (quantity × price), when it shows one as text.
function rowAmountCents(item) {
  if (typeof item.row.querySelectorAll !== "function") return null;
  const amounts = [...item.row.querySelectorAll("span, div, td, p, strong, b")].filter(el => el.children.length === 0 && MONEY_TEXT.test(leafText(el)));
  return amounts.length ? centsFromMoneyText(leafText(amounts[amounts.length - 1])) : null;
}

function readRowActual(item) {
  return {
    name: readField(item.name),
    description: item.description ? readField(item.description) : null,
    quantity: item.quantity ? Number(readField(item.quantity)) : null,
    unitCents: rowPriceCents(item),
    amountCents: rowAmountCents(item),
  };
}

function pageMentions(doc, needle) {
  const wanted = String(needle || "").trim().toLowerCase();
  if (!wanted) return false;
  const inText = pageLeaves(doc).some(el => leafText(el).toLowerCase().includes(wanted));
  return inText || [...doc.querySelectorAll("input")].some(el => outsidePanel(el) && String(el.value || "").toLowerCase().includes(wanted));
}

const check = (id, label, expected, actual, status, kind = "text") => ({ id, label, expected, actual, status, kind });
const textStatus = (expected, actual) => (actual === null ? "unverified" : String(actual).trim().toLowerCase() === String(expected).trim().toLowerCase() ? "verified" : "failed");
const centsStatus = (expected, actual) => (actual === null ? "unverified" : actual === expected ? "verified" : "failed");

// One charge against the row that carries it.
function chargeChecks(charge, item) {
  const id = field => `${charge.key}.${field}`;
  if (!item) return [check(id("price"), `${charge.label}: price`, charge.unitCents, null, "failed", "money")];
  const actual = readRowActual(item);
  const checks = [check(id("name"), `${charge.label}: name`, charge.name, actual.name, textStatus(charge.name, actual.name))];
  if (charge.description) {
    const kept = actual.description === null ? null : actual.description.replace(/\s*·\s*/g, "\n");
    const wanted = charge.description.split("\n").map(line => line.trim()).filter(Boolean).join("\n");
    checks.push(check(id("description"), `${charge.label}: description`, "as reviewed", kept === null ? null : kept === wanted ? "as reviewed" : "different", textStatus(wanted, kept)));
  }
  checks.push(check(id("quantity"), `${charge.label}: quantity`, charge.quantity, actual.quantity, actual.quantity === null ? "unverified" : actual.quantity === charge.quantity ? "verified" : "failed"));
  if (charge.unitCents !== null) {
    checks.push(check(id("price"), `${charge.label}: price`, charge.unitCents, actual.unitCents, centsStatus(charge.unitCents, actual.unitCents), "money"));
    const amount = charge.unitCents * charge.quantity;
    if (actual.amountCents !== null) checks.push(check(id("amount"), `${charge.label}: line amount`, amount, actual.amountCents, centsStatus(amount, actual.amountCents), "money"));
  }
  return checks;
}

const SHOWN_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const SHOWN_DATE = /^([a-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/i;
const DUE_LABEL = /^(payment\s+due|due\s+date):?$/i;

// Pixieset's due date is a date picker, not a field: this reads the date it shows ("Jan 8, 2027") as 01/08/2027.
function shownDueDate(doc) {
  const label = pageLeaves(doc).find(el => el.tagName === "LABEL" && DUE_LABEL.test(leafText(el)));
  const shown = label?.parentElement ? [...label.parentElement.querySelectorAll("span, div, button")].map(leafText).map(text => SHOWN_DATE.exec(text)).find(Boolean) : null;
  const month = shown ? SHOWN_MONTHS.indexOf(shown[1].toLowerCase()) + 1 : 0;
  return month ? `${String(month).padStart(2, "0")}/${shown[2].padStart(2, "0")}/${shown[3]}` : null;
}

function footerChecks(draft, doc) {
  const note = doc.querySelector(INVOICE_SELECTORS.note);
  const checks = [check("note", "Notes", "as reviewed", note ? (readField(note) === draft.note.trim() ? "as reviewed" : "different") : null, note ? textStatus(draft.note, readField(note)) : "unverified")];
  const due = dueDateForPixieset(draft.dueDate);
  if (due) {
    const input = doc.querySelector(INVOICE_SELECTORS.dueDate);
    const actual = input ? readField(input) : shownDueDate(doc);
    checks.push(check("dueDate", "Due date", due, actual, textStatus(due, actual)));
  }
  const client = pageMentions(doc, draft.client.email) || pageMentions(doc, draft.client.name);
  checks.push(check("client", "Client", "this client", client ? "this client" : null, client ? "verified" : "unverified"));
  return checks;
}

const FINANCIAL_FIELD = /\.(price|quantity|amount)$/;

// Green needs every financial value read and matching; any that does not match is red; anything unread is yellow.
function validationState(checks, total, unexpected) {
  const money = [...checks.filter(c => FINANCIAL_FIELD.test(c.id)), total];
  if (money.some(c => c.status === "failed") || unexpected.some(row => row.unitCents)) return "failed";
  const open = [...checks, total].some(c => c.status !== "verified");
  return open || unexpected.length ? "partial" : "verified";
}

/**
 * Compares the reviewed draft with what the Pixieset editor holds right now.
 * Reads only. Line items are compared one by one, so two wrong lines that
 * happen to add up to the right total still fail.
 */
function reconcileInvoice(draft, doc = document) {
  const charges = invoiceCharges(draft);
  const { assigned, unexpected } = assignInvoiceRows(doc, charges);
  const checks = [...charges.flatMap(charge => chargeChecks(charge, assigned.get(charge.key) ?? null)), ...footerChecks(draft, doc)];
  const expectedTotal = chargesTotalCents(charges);
  const page = readPageTotals(doc);
  const lineSum = findInvoiceRows(doc).reduce((sum, item) => sum + (rowPriceCents(item) ?? 0) * (item.quantity ? Number(readField(item.quantity)) || 0 : 1), 0);
  const actualTotal = page.totalCents ?? lineSum;
  const totalStatus = expectedTotal === null ? "unverified" : page.totalCents === null ? (lineSum === expectedTotal ? "unverified" : "failed") : centsStatus(expectedTotal, page.totalCents);
  const total = check("total", "Invoice total", expectedTotal, actualTotal, totalStatus, "money");
  const extra = unexpected.map(readRowActual);
  return {
    state: validationState(checks, total, extra),
    checks, total, charges, unexpected: extra,
    totalSource: page.totalCents === null ? "line items (Pixieset's own total was not found on the page)" : "Pixieset's total",
    discrepancyCents: expectedTotal === null ? null : expectedTotal - actualTotal,
    retainer: { percent: draft.pricing.retainerPercent ?? null, depositCents: draft.pricing.depositCents ?? null, remainingCents: draft.pricing.remainingCents ?? null },
  };
}

/** The financial values alone, as one string: when it changes, an earlier verification no longer stands. */
function invoiceFinancialSignature(doc = document) {
  const rows = findInvoiceRows(doc).map(item => [readField(item.name), item.quantity ? readField(item.quantity) : "", rowPriceCents(item)]);
  return JSON.stringify([rows, readPageTotals(doc)]);
}

/**
 * The fields a retry may write again: the ones that failed or could not be
 * read, where there is a field to write. A line whose amount did not follow
 * has its quantity and price written again.
 */
function retryableFields(result) {
  const open = result.checks.filter(c => c.status !== "verified");
  const direct = open.filter(c => /^(.+\.(name|description|quantity|price)|note|dueDate)$/.test(c.id)).map(c => c.id);
  const lines = open.filter(c => /\.amount$/.test(c.id)).flatMap(c => ["quantity", "price"].map(field => c.id.replace(/amount$/, field)));
  return [...new Set([...direct, ...lines])];
}
