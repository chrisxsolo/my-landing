// SoloXSnaps → PixiSet Autofill: keeping the invoice panel in step with its
// own fields. The session date, location, package, length and start time are
// "overrides": changing one sends it to the server, which resolves the whole
// booking again by the same rules (price, description, travel, county, end
// time), so the browser holds no pricing or scheduling rule of its own. Money
// typed in the panel (price, travel, add-ons, retainer share) is plain
// arithmetic and is worked out here as it is typed.

const OVERRIDE_KEYS = ["date", "location", "durationMinutes", "startTime"];

// A hand-edited field survives a recalculation unless the changed override
// is what that field is worked out from.
const OVERRIDE_RESETS = {
  date: ["dueDate"],
  location: ["location", "travelCents"],
  durationMinutes: ["itemName", "baseCents", "description"],
  startTime: [],
};

const ADD_ON_EDIT_PREFIX = "addon:";
const DESCRIPTION_LINE_LABELS = ["Location", "Date", "Time"];
const MAX_OVERRIDE_MINUTES = 480;

// What is being reviewed right now: the thread's facts as the server sent
// them (returned with each recalculation so Gmail is not read again), the
// overrides set so far, and the fields typed into by hand.
let invoiceSession = null;

function beginInvoiceSession(inquiryId, facts) {
  invoiceSession = { inquiryId, facts: facts ?? null, overrides: {}, dirty: new Set() };
  return invoiceSession;
}

// An override as the server takes it, or undefined when the field was
// cleared or holds nothing usable (the override is then dropped).
function overrideValue(key, raw) {
  const text = String(raw ?? "").trim();
  if (key === "date") return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
  if (key === "startTime") return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : undefined;
  if (key === "location") return text ? text.slice(0, 160) : undefined;
  const minutes = Number(text);
  return Number.isInteger(minutes) && minutes > 0 && minutes <= MAX_OVERRIDE_MINUTES ? minutes : undefined;
}

function nextOverrides(overrides, key, raw) {
  const next = { ...overrides };
  const value = overrideValue(key, raw);
  if (value === undefined) delete next[key]; else next[key] = value;
  return next;
}

function sameOverrides(a, b) {
  return OVERRIDE_KEYS.every(key => a[key] === b[key]);
}

// The hand-edited fields that outlive a change to `changedKey`, with their values.
function preservedEdits(root, dirty, changedKey) {
  const reset = OVERRIDE_RESETS[changedKey] || [];
  const edits = {};
  for (const key of dirty) {
    const el = root.querySelector(`[data-invoice-key="${key}"]`);
    if (el && !reset.includes(key)) edits[key] = el.value;
  }
  // Add-on quantities are always the photographer's own choice.
  for (const el of root.querySelectorAll("[data-addon-key]")) edits[`${ADD_ON_EDIT_PREFIX}${el.dataset.addonKey}`] = el.value;
  return edits;
}

// A hand-edited description keeps its own wording; only its Location, Date
// and Time lines are brought in line with the recalculated draft.
function mergeDescriptionLines(edited, fresh) {
  const labelled = line => DESCRIPTION_LINE_LABELS.some(label => line.startsWith(`${label}: `));
  const kept = String(edited).split("\n").filter(line => !labelled(line));
  const current = String(fresh).split("\n").filter(labelled);
  return [...kept, ...current].join("\n").trim();
}

// Puts the preserved edits back after a re-render. Returns the keys restored,
// which stay marked as hand-edited.
function restoreEdits(root, edits, draft) {
  const restored = [];
  for (const [key, value] of Object.entries(edits)) {
    if (key.startsWith(ADD_ON_EDIT_PREFIX)) {
      const field = [...root.querySelectorAll("[data-addon-key]")].find(el => el.dataset.addonKey === key.slice(ADD_ON_EDIT_PREFIX.length));
      if (field) field.value = value;
      continue;
    }
    const el = root.querySelector(`[data-invoice-key="${key}"]`);
    if (!el) continue;
    el.value = key === "description" ? mergeDescriptionLines(value, draft.session.description) : value;
    restored.push(key);
  }
  return restored;
}

const TIME_STATUS_LABELS = {
  confirmed: "Confirmed",
  proposed: "Requested in email — not confirmed",
  calculated: "Suggested — not confirmed by the client",
  unresolved: "Not set",
  none: "No time yet",
};

function timeNeedsApproval(detail) {
  return Boolean(detail && detail.start && (detail.status === "calculated" || detail.status === "proposed"));
}

// Wires the override fields: each change asks the server for the booking
// again. `recalculate(key, rawValue)` does the asking.
function wireInvoiceOverrides(root, draft, session, recalculate) {
  for (const el of root.querySelectorAll("[data-override-key]")) {
    el.addEventListener("change", () => recalculate(el.dataset.overrideKey, el.value));
  }
  root.querySelector('[data-invoice-key="location"]')?.addEventListener("change", event => recalculate("location", event.target.value));
  const detail = draft.session.timeDetail;
  root.querySelector("#sxs-approve-time")?.addEventListener("click", () => { if (timeNeedsApproval(detail)) recalculate("startTime", detail.start); });
  for (const el of root.querySelectorAll("[data-invoice-key]")) {
    el.addEventListener("input", () => session.dirty.add(el.dataset.invoiceKey));
  }
}

const OVERRIDE_NAMES = { date: "session date", location: "location", durationMinutes: "session length", startTime: "start time" };

/**
 * One of the session's own fields changed: the server resolves the booking
 * again with it, and the panel is redrawn from the answer. Fields typed into
 * by hand are put back unless the change is what they are worked out from.
 * A failed recalculation leaves the panel as it was and says so.
 */
async function recalculateInvoiceDraft(key, raw) {
  const session = invoiceSession;
  if (!session) return;
  const overrides = nextOverrides(session.overrides, key, raw);
  if (sameOverrides(overrides, session.overrides)) return;
  const view = currentView;
  const edits = preservedEdits(document, session.dirty, key);
  const statusEl = document.getElementById("sxs-date-status");
  const fillBtn = document.getElementById("sxs-fill");
  if (statusEl) statusEl.textContent = `Recalculating for the new ${OVERRIDE_NAMES[key]}…`;
  const wasDisabled = Boolean(fillBtn?.disabled);
  if (fillBtn) fillBtn.disabled = true;
  try {
    const { draft } = await apiFetch("/api/extension/invoice-draft", { method: "POST", body: JSON.stringify({ inquiry_id: session.inquiryId, facts: session.facts, overrides }) });
    if (!isCurrentView(view) || invoiceSession !== session) return;
    session.overrides = overrides;
    renderInvoiceDraft(draft, `Recalculated for the new ${OVERRIDE_NAMES[key]}. Fields you typed were kept.`);
    session.dirty = new Set(restoreEdits(document, edits, draft));
    refreshInvoiceTotals(draft);
  } catch (err) {
    if (!isCurrentView(view) || invoiceSession !== session) return;
    if (statusEl) statusEl.textContent = `Could not recalculate (${err.message}). The panel still shows the earlier figures.`;
    if (fillBtn) fillBtn.disabled = wasDisabled;
  }
}
