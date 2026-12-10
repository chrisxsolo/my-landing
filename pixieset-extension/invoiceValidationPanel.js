// SoloXSnaps → PixiSet Autofill: the Invoice Validation section of the panel.
// It shows expected against actual for every financial value, the state in
// words and colour, and three controls: revalidate (reads only), retry the
// failed fields (writes only those), and copy a diagnostic report. After a
// validation it watches the invoice: when a financial value changes, the
// earlier result is withdrawn and the invoice is read again.

const VALIDATION_SECTION_ID = "sxs-validation";
const RECHECK_DELAY_MS = 700;
const STATUS_WORDS = { verified: "Verified", failed: "Failed", unverified: "Unverified" };
const STATE_MESSAGES = {
  none: "Autofill has not run, or the invoice has not been checked since it changed.",
  verified: "All applicable financial values have been verified successfully. Invoice is ready for manual review.",
  partial: "Some fields could not be populated or independently verified. Check them in Pixieset before sending.",
  failed: "The actual Pixieset invoice does not match the expected invoice. Invoice requires correction before sending.",
};

// The draft being reconciled, the last result, and what the fill logged.
let invoiceValidation = null;

function validationMoney(cents) {
  return cents === null || cents === undefined ? "—" : fmtCents(cents);
}

function moneyRow(label, expected, actual, status) {
  const cls = status === "failed" ? ' class="sxs-val-bad"' : "";
  return `<tr${cls}><th scope="row">${esc(label)}</th><td>${esc(validationMoney(expected))}</td><td>${esc(actual)}</td></tr>`;
}

// Expected against actual, one row per charge, then the total, the retainer split and the discrepancy.
function validationTable(result) {
  // A line whose amount did not follow its price is shown as its own failing row.
  const lines = result.checks.filter(c => /\.price$/.test(c.id) || (/\.amount$/.test(c.id) && c.status === "failed"));
  const rows = lines.map(c => moneyRow(c.label.replace(/: price$/, ""), c.expected, validationMoney(c.actual), c.status));
  if (!result.charges.some(charge => charge.key === TRAVEL_CHARGE_KEY)) rows.push(moneyRow("Travel fee", 0, validationMoney(0), "verified"));
  for (const row of result.unexpected) rows.push(moneyRow(`Unexpected item: ${row.name || "unnamed"}`, 0, validationMoney(row.unitCents ?? 0), row.unitCents ? "failed" : "unverified"));
  rows.push(moneyRow("Invoice total", result.total.expected, validationMoney(result.total.actual), result.total.status));
  rows.push(moneyRow("Retainer", result.retainer.depositCents, "not set by Autofill", "unverified"));
  rows.push(moneyRow("Remaining balance", result.retainer.remainingCents, "not set by Autofill", "unverified"));
  rows.push(moneyRow("Discrepancy", result.discrepancyCents, "", result.discrepancyCents ? "failed" : "verified"));
  return `<table class="sxs-val-table"><thead><tr><th scope="col">Financial field</th><th scope="col">Expected</th><th scope="col">Actual</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

function validationFieldList(result) {
  const items = [...result.checks, result.total]
    .map(c => `<li class="sxs-val-${c.status}">${esc(c.label)}: ${STATUS_WORDS[c.status]}</li>`);
  return `<ul class="sxs-val-fields">${items.join("")}</ul>`;
}

function validationControls(result) {
  const retry = result && retryableFields(result).length ? `<button type="button" id="sxs-val-retry" class="sxs-link-btn">Retry failed fields</button>` : "";
  const copy = result ? `<button type="button" id="sxs-val-copy" class="sxs-link-btn">Copy validation report</button>` : "";
  return `<div class="sxs-val-controls"><button type="button" id="sxs-val-recheck" class="sxs-link-btn">Revalidate invoice</button>${retry}${copy}</div>`;
}

function validationHtml(state, result, note) {
  const source = result ? `<div class="sxs-field-sub">Actual total read from ${esc(result.totalSource)}. The retainer schedule is not written by Autofill and is not checked.</div>` : "";
  return `<div class="sxs-val sxs-val-state-${state}" role="status" aria-live="polite">`
    + `<div class="sxs-val-title">Invoice Validation — ${VALIDATION_STATES[state]}</div>`
    + (state === "failed" ? `<div class="sxs-val-warning">⚠ ${esc(STATE_MESSAGES.failed)}</div>` : "")
    + (result ? validationTable(result) + validationFieldList(result) : "")
    + `<div class="sxs-val-status">${esc(note || STATE_MESSAGES[state])}</div>${source}${validationControls(result)}</div>`;
}

function renderValidation(note = "") {
  const section = document.getElementById(VALIDATION_SECTION_ID);
  if (!section || !invoiceValidation) return;
  const { result } = invoiceValidation;
  section.innerHTML = validationHtml(result ? result.state : "none", result, note);
  section.querySelector("#sxs-val-recheck")?.addEventListener("click", () => revalidateInvoice("Read again from Pixieset. Nothing was changed."));
  section.querySelector("#sxs-val-retry")?.addEventListener("click", retryFailedInvoiceFields);
  section.querySelector("#sxs-val-copy")?.addEventListener("click", copyValidationReport);
}

/** Starts the section for a draft, in the grey "not verified" state. `expected` returns the draft as the panel shows it now. */
function beginInvoiceValidation(expected) {
  invoiceValidation = { expected, result: null, log: [], signature: null, busy: false };
  renderValidation();
}

/** Reads the invoice again and shows the comparison. Never writes to Pixieset. */
function revalidateInvoice(note = "") {
  if (!invoiceValidation) return null;
  invoiceValidation.result = reconcileInvoice(invoiceValidation.expected(), document);
  invoiceValidation.signature = invoiceFinancialSignature(document);
  renderValidation(note);
  watchInvoiceChanges();
  return invoiceValidation.result;
}

// One fill, then a pause: Pixieset recalculates its amounts after the last field is left.
async function fillPass(session, only) {
  const run = await fillInvoiceFromDraft(session.expected(), document, only);
  session.log = [...session.log, ...run.log, ...run.skipped.map(item => `not filled: ${item}`)].slice(-40);
  await new Promise(resolve => setTimeout(resolve, FIELD_SETTLE_MS * 2));
  return run;
}

/** Fills (everything, or only the named fields), then validates what Pixieset now holds. */
async function fillAndValidateInvoice(only = null) {
  const session = invoiceValidation;
  if (!session || session.busy) return null;
  session.busy = true;
  try {
    let run = await fillPass(session, only);
    if (invoiceValidation !== session) return null;
    let result = revalidateInvoice();
    // One second pass, for what a save in flight undid: only the fields that did not hold, and never more than once.
    const again = only ? [] : retryableFields(result).filter(id => /\.(quantity|price)$/.test(id));
    if (result.state === "failed" && again.length) {
      session.log = [...session.log, `second pass: ${again.join(", ")}`];
      const second = await fillPass(session, new Set(again));
      if (invoiceValidation !== session) return null;
      run = { filled: run.filled + second.filled, skipped: second.skipped.length ? second.skipped : run.skipped.filter(item => !/ price | quantity /.test(` ${item} `)), log: [...run.log, ...second.log] };
      result = revalidateInvoice();
    }
    return { run, result };
  } finally {
    session.busy = false;
  }
}

async function retryFailedInvoiceFields() {
  if (!invoiceValidation?.result) return;
  const only = new Set(retryableFields(invoiceValidation.result));
  if (!only.size) return;
  const outcome = await fillAndValidateInvoice(only);
  if (outcome) renderValidation(`Retried ${only.size} field${only.size === 1 ? "" : "s"}; everything else was left as it was. ${STATE_MESSAGES[outcome.result.state]}`);
}

/** The one-line completion status under the Fill button. */
function invoiceCompletionStatus(result) {
  if (result.state === "verified") return "Autofill complete. Financial validation passed.";
  if (result.state === "failed") return "Autofill incomplete. Financial discrepancy detected.";
  return "Autofill complete, but not everything could be verified. See Invoice Validation.";
}

/** The diagnostic report: values and statuses only, with no client name, email, description or note text. */
function validationReport(result, log) {
  const money = c => `${c.label}: expected ${validationMoney(c.expected)}, actual ${validationMoney(c.actual)} (${STATUS_WORDS[c.status]})`;
  const lines = [
    `SoloXSnaps Autofill ${runningVersion() || "(version unknown)"}: invoice validation`,
    `State: ${VALIDATION_STATES[result.state]}`,
    ...result.checks.filter(c => c.kind === "money").map(money),
    money(result.total),
    `Total read from: ${result.totalSource}`,
    `Discrepancy (expected minus actual): ${validationMoney(result.discrepancyCents)}`,
    `Expected retainer / remaining: ${validationMoney(result.retainer.depositCents)} / ${validationMoney(result.retainer.remainingCents)} (not checked)`,
    `Failed fields: ${result.checks.filter(c => c.status === "failed").map(c => c.label).join("; ") || "none"}`,
    `Unverified fields: ${[...result.checks, result.total].filter(c => c.status === "unverified").map(c => c.label).join("; ") || "none"}`,
    `Unexpected line items: ${result.unexpected.length}`,
    `Technical notes: ${log.length ? log.join(" | ") : "none"}`,
  ];
  return lines.join("\n");
}

async function copyValidationReport() {
  if (!invoiceValidation?.result) return;
  const report = validationReport(invoiceValidation.result, invoiceValidation.log);
  try {
    await navigator.clipboard.writeText(report);
    renderValidation("Validation report copied.");
  } catch (err) {
    console.error("SoloXSnaps: copying the validation report failed", err);
    renderValidation("The report could not be copied. Select it from the browser console instead.");
    console.info(report);
  }
}

// ── an earlier verification does not outlive a change to the invoice ─────────

let invoiceWatch = null;

// One check per delay, however often the page changes: a busy page that
// re-renders constantly must not keep pushing the check back.
function scheduleInvoiceRecheck() {
  if (!invoiceValidation?.result || invoiceValidation.busy || invoiceWatch.timer) return;
  invoiceWatch.timer = setTimeout(() => {
    invoiceWatch.timer = null;
    if (!invoiceValidation?.result || invoiceValidation.busy) return;
    if (invoiceFinancialSignature(document) === invoiceValidation.signature) return;
    revalidateInvoice("The invoice changed after it was checked, so it was read again.");
  }, RECHECK_DELAY_MS);
}

function watchInvoiceChanges() {
  if (invoiceWatch) return;
  invoiceWatch = { timer: null };
  const fromPage = event => { if (outsidePanel(event.target)) scheduleInvoiceRecheck(); };
  document.addEventListener("input", fromPage, true);
  document.addEventListener("change", fromPage, true);
  new MutationObserver(records => { if (records.some(record => outsidePanel(record.target.nodeType === 1 ? record.target : record.target.parentElement || document.body))) scheduleInvoiceRecheck(); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
}
