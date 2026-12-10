// SoloXSnaps → PixiSet Autofill: the editable invoice review shown before
// anything touches Pixieset. Edits are read back into the draft on fill.

const TRAVEL_LABELS = {
  verified: "Approved fee",
  included: "Included (San Francisco)",
  unknown: "Unknown — needs a fee",
  none: "None",
};

const LOCATION_SOURCE_LABELS = {
  email: "confirmed in email",
  inquiry: "from the inquiry",
  school: "assumed: the school's campus",
  unknown: "not known",
};

const DATE_LABELS = { confirmed: "confirmed in email", tentative: "tentative", unknown: "unknown" };

function previewRow(label, html) {
  return `<div class="sxs-field-row"><span class="sxs-field-label">${label}</span>${html}</div>`;
}

function previewValue(text) {
  return `<span class="sxs-field-val">${esc(text)}</span>`;
}

function previewInput(key, value, extra = "") {
  return `<input class="sxs-field-input" data-invoice-key="${key}" value="${esc(value)}" spellcheck="false" ${extra}/>`;
}

// The line break after the tag is the one HTML drops, so the text's own first line survives.
function previewTextarea(key, value, rows = 3) {
  return `<textarea class="sxs-field-input sxs-note-input" data-invoice-key="${key}" rows="${rows}" spellcheck="false">\n${esc(value)}</textarea>`;
}

function previewTotal(draft) {
  return draft.pricing.totalCents === null ? "— (confirm the flagged items)" : fmtCents(draft.pricing.totalCents);
}

// The retainer share for this invoice: the booking policy's, as the server
// sent it (worked back from its split for an older API, half with neither).
function draftRetainerPercent(pricing) {
  if (Number.isFinite(pricing.retainerPercent)) return pricing.retainerPercent;
  const known = Number.isInteger(pricing.depositCents) && pricing.totalCents > 0;
  return known ? Math.round((pricing.depositCents / pricing.totalCents) * 10000) / 100 : 50;
}

// The retainer and the balance for a total at a retainer share. A total that
// is not settled has neither.
function previewSplit(totalCents, percent) {
  if (totalCents === null) return { depositCents: null, remainingCents: null };
  const depositCents = Math.round((totalCents * percent) / 100);
  return { depositCents, remainingCents: totalCents - depositCents };
}

function previewMoney(cents) {
  return cents === null ? "—" : fmtCents(cents);
}

function previewTravelAmount(travel) {
  return travel.kind === "unknown" ? "" : fmtCents(travel.amountCents ?? 0);
}

function previewMessages(draft) {
  const reasons = draft.reviewReasons.map(r => `<li class="sxs-review-reason">${esc(r)}</li>`).join("");
  const warnings = draft.warnings.map(w => `<li class="sxs-warning">${esc(w)}</li>`).join("");
  if (!reasons && !warnings) return "";
  return `<ul class="sxs-messages">${reasons}${warnings}</ul>`;
}

function timeUnresolved(draft) {
  return draft.session.timeDetail?.status === "unresolved";
}

// Ticking the box lets the checked fields be filled. It never sets a time:
// an unresolved session time stays unset, and the label says so.
function previewConfirmation(draft) {
  if (draft.status !== "review") return "";
  const text = timeUnresolved(draft)
    ? "I've checked the flagged fields. The session time stays unset and will not be filled."
    : "I've checked the flagged fields";
  return `<label class="sxs-confirm-row"><input type="checkbox" id="sxs-review-confirm" /> ${text}</label>`;
}

function previewSub(text) {
  return text ? `<span class="sxs-field-sub">${esc(text)}</span>` : "";
}

// The session time with how it stands. The start is a field: typing one, or
// approving a suggested one, makes it the photographer's time and puts it in
// the description. A suggested or requested time is labelled as not
// confirmed and stays out of the description until then. An unresolved one
// shows why and offers a retry. An older API response has no timeDetail and
// shows the bare time.
function previewTimeRows(session) {
  const detail = session.timeDetail;
  if (!detail) return previewRow("Session time", previewValue(session.time ?? "—"));
  const start = `<input class="sxs-field-input" type="time" step="900" data-override-key="startTime" value="${esc(detail.start ?? "")}" aria-label="Session start time" />`;
  const standing = previewSub(session.time ? `${TIME_STATUS_LABELS[detail.status] ?? detail.status}: ${session.time}` : TIME_STATUS_LABELS[detail.status] ?? "");
  const zone = previewSub([detail.zoneAbbreviation, detail.timeZone].filter(Boolean).join(" · "));
  const source = detail.status === "none" ? "" : previewSub(detail.sourceLabel);
  const why = detail.status === "unresolved"
    ? `${previewSub(detail.unresolvedReason)}<button type="button" id="sxs-time-retry" class="sxs-link-btn">Retry the lookup</button>` : "";
  const approve = timeNeedsApproval(detail)
    ? `<button type="button" id="sxs-approve-time" class="sxs-link-btn">Approve this time: add it to the description as confirmed</button>` : "";
  const cls = detail.status === "unresolved" ? "sxs-field-val sxs-time-unresolved" : "sxs-field-val";
  const time = previewRow("Start time", `<span class="${cls}">${start}${standing}${zone}${source}${why}${approve}</span>`);
  if (!detail.sunset) return time;
  const sunset = `<span class="sxs-field-val">${esc(detail.sunset.local)}${previewSub(detail.sunset.source)}${previewSub(detail.sunset.locality)}</span>`;
  return time + previewRow("Sunset", sunset);
}

// The package as a choice of the lengths the server offers for this service,
// and the length itself. Changing either re-resolves the booking.
function previewPackageChoiceRow(session) {
  const choices = Array.isArray(session.packageChoices) ? session.packageChoices : [];
  if (!choices.length) return "";
  const listed = choices.some(c => c.durationMinutes === session.durationMinutes);
  const options = choices.map(c => `<option value="${c.durationMinutes}"${c.durationMinutes === session.durationMinutes ? " selected" : ""}>${esc(c.label)}</option>`).join("");
  const other = listed ? "" : `<option value="" selected>${session.durationMinutes ? "Another length" : "Not chosen"}</option>`;
  return previewRow("Package", `<select class="sxs-field-input" data-override-key="durationMinutes" aria-label="Package">${other}${options}</select>`);
}

function previewDurationRow(session) {
  const value = Number.isInteger(session.durationMinutes) ? String(session.durationMinutes) : "";
  const input = `<input class="sxs-field-input" type="number" min="15" step="15" data-override-key="durationMinutes" value="${value}" placeholder="minutes" aria-label="Session length in minutes" />`;
  return previewRow("Duration (min)", input);
}

function previewPackageRow(session) {
  return session.packageNote ? previewRow("Package source", previewValue(session.packageNote)) : "";
}

// What the fill did about the session time. Pixieset's invoice editor has no
// session-time field: a confirmed time travels in the description, and one
// that is only suggested or requested is not written at all.
function invoiceTimeSummary(draft) {
  if (timeUnresolved(draft)) return " Session time is still unresolved and was not filled.";
  if (!draft.session.time) return "";
  if (/^Time: /m.test(draft.session.description)) return " The session time is in the description.";
  if (!draft.session.timeDetail) return ` Pixieset's invoice has no session-time field, so ${draft.session.time} was not written to it.`;
  return ` The time ${draft.session.time} is not confirmed, so it was not written. Approve it in the panel to add it to the description.`;
}

// A price the server would not confirm is not offered for filling. The field
// starts empty and the rate-card and thread figures sit beside it for
// reference, so a fill can only write a price the reviewer typed. An older
// API sends no baseConfirmed and keeps the filled-in base.
function basePriceUnconfirmed(pricing) {
  return pricing.baseConfirmed === false;
}

// The add-ons the server folded into the session line; 0 for an older API.
function draftAddOnCents(pricing) {
  return Number.isInteger(pricing.addOnCents) && pricing.addOnCents <= pricing.baseCents ? pricing.addOnCents : 0;
}

// One quantity field per add-on the rate card sells for this service, at the
// catalog's price; each one with a quantity becomes its own line item. An
// add-on already on the draft that the list does not carry keeps its own row.
function previewAddOnRows(pricing) {
  const chosen = draftAddOns(pricing);
  const options = Array.isArray(pricing.addOnOptions) ? pricing.addOnOptions : [];
  const listed = [...options, ...chosen.filter(line => !options.some(option => option.key === line.key))];
  return listed.map(option => {
    const quantity = chosen.find(line => line.key === option.key)?.quantity ?? 0;
    const input = `<input class="sxs-field-input" type="number" min="0" step="1" data-addon-key="${esc(option.key)}" data-addon-cents="${Number(option.unitCents)}" data-addon-label="${esc(option.label)}" value="${quantity}" aria-label="Quantity of ${esc(option.label)}" />`;
    return previewRow("Add-on", `<span class="sxs-field-val">${input}${previewSub(`${option.label} · ${fmtCents(option.unitCents)} each`)}</span>`);
  }).join("");
}

// The add-on lines as the panel has them now; the draft's own for an older API that sent no list.
function reviewedAddOns(pricing, root) {
  const fields = typeof root.querySelectorAll === "function" ? [...root.querySelectorAll("[data-addon-key]")] : [];
  if (!fields.length) return draftAddOns(pricing);
  return fields.map(el => ({ key: el.dataset.addonKey, label: el.dataset.addonLabel, quantity: Math.floor(Number(el.value)), unitCents: Number(el.dataset.addonCents) }))
    .filter(line => Number.isInteger(line.quantity) && line.quantity > 0 && Number.isInteger(line.unitCents) && line.unitCents > 0);
}

// The package price on its own: the session line without its add-ons, which have their own field.
function previewBaseRow(pricing) {
  const packageCents = pricing.baseCents - draftAddOnCents(pricing);
  if (!basePriceUnconfirmed(pricing)) return previewRow("Base price", previewInput("baseCents", fmtCents(packageCents)));
  const rateCard = packageCents > 0 ? previewSub(`Rate card: ${fmtCents(packageCents)}`) : "";
  const thread = Number.isInteger(pricing.agreedTotalCents) ? previewSub(`Mentioned in email: ${fmtCents(pricing.agreedTotalCents)}`) : "";
  const input = previewInput("baseCents", "", 'placeholder="enter the agreed price" aria-label="Base price, not confirmed"');
  return previewRow("Base price", `<span class="sxs-field-val">${input}${previewSub("Not confirmed: nothing is filled until you enter it")}${rateCard}${thread}</span>`);
}

// The session date with how it stands. It is a field: a date the
// photographer enters or accepts is theirs, becomes the due date and goes in
// the description. A date the client only asked for is shown, never hidden,
// and the label never calls a request confirmed. An older API sends no
// dateStatus.
function previewDateRow(session, dueDate) {
  const byHand = Array.isArray(session.overridden) && session.overridden.includes("date");
  const label = byHand ? "set by you" : DATE_STATUS_LABELS[session.dateStatus] ?? DATE_LABELS[session.dateConfidence] ?? "status not known";
  const input = `<input class="sxs-field-input" type="date" data-override-key="date" value="${esc(session.date ?? "")}" aria-label="Session date" />`;
  const shown = session.date ? previewSub(formatSessionDate(session.date) || session.date) : "";
  const canAccept = session.date && session.dateStatus && session.dateStatus !== "confirmed" && !dueDate;
  const accept = canAccept
    ? `<button type="button" id="sxs-accept-date" class="sxs-link-btn">The client agreed to this date: use it as the due date</button>`
    : "";
  return previewRow("Session date", `<span class="sxs-field-val">${input}${shown}${previewSub(label)}${accept}</span>`);
}

// Manual acceptance of a requested date against an API that cannot
// recalculate: the reviewer puts it in the due-date field, which stays
// editable. Nothing is sent anywhere.
function acceptSessionDateAsDue(draft, root = document) {
  const input = root.querySelector('[data-invoice-key="dueDate"]');
  if (!input || !draft.session.date) return;
  input.value = draft.session.date;
  const button = root.querySelector("#sxs-accept-date");
  if (button) { button.textContent = "Due date set from the session date (accepted by you)"; button.disabled = true; }
}

function buildInvoicePreview(draft) {
  const { client, session, pricing } = draft;
  const statusText = draft.status === "ready" ? "✓ Ready to fill" : "⚠ Needs review";
  const travelSource = `${TRAVEL_LABELS[pricing.travel.kind] ?? pricing.travel.kind}${pricing.travel.place ? ` · ${pricing.travel.place}` : ""}`;
  return [
    `<div class="sxs-status sxs-status-${draft.status}">${statusText}</div>`,
    previewMessages(draft),
    previewRow("Client", previewValue(client.name)),
    previewRow("Email", previewValue(client.email)),
    previewRow("Item", previewInput("itemName", session.itemName)),
    previewRow("Description", previewTextarea("description", session.description, 5)),
    previewRow("Quantity", previewValue(String(session.quantity))),
    previewBaseRow(pricing),
    previewPackageChoiceRow(session),
    previewPackageRow(session),
    previewDurationRow(session),
    previewAddOnRows(pricing),
    previewRow("Location", previewInput("location", session.location ?? "")),
    previewRow("Location source", previewValue(LOCATION_SOURCE_LABELS[session.locationSource] ?? session.locationSource)),
    previewRow("School", previewValue(session.school ?? "—")),
    previewRow("Travel", previewValue(travelSource)),
    previewRow("Travel fee", previewInput("travelCents", previewTravelAmount(pricing.travel), 'placeholder="enter a fee"')),
    previewRow("Total", `<span class="sxs-field-val" id="sxs-invoice-total">${esc(previewTotal(draft))}</span>`),
    previewRow("Retainer %", previewInput("retainerPercent", String(draftRetainerPercent(pricing)), 'inputmode="decimal" aria-label="Retainer percentage"')),
    previewRow("Retainer", `<span class="sxs-field-val" id="sxs-invoice-deposit">${esc(previewMoney(previewSplit(pricing.totalCents, draftRetainerPercent(pricing)).depositCents))}</span>`),
    previewRow("Remaining", `<span class="sxs-field-val" id="sxs-invoice-remaining">${esc(previewMoney(previewSplit(pricing.totalCents, draftRetainerPercent(pricing)).remainingCents))}</span>`),
    previewDateRow(session, draft.dueDate),
    previewTimeRows(session),
    previewRow("Due date", previewInput("dueDate", draft.dueDate ?? "", 'placeholder="left unchanged"')),
    previewRow("Note", previewTextarea("note", draft.note)),
    previewConfirmation(draft),
  ].join("");
}

const LOCATION_LINE_RE = /^Location: .*$/m;

// The description's own "Location:" line follows the Location field, so an
// edited place is not written one way on the line item and another above it.
// The total, retainer and balance follow the price, add-on, travel and
// retainer-share fields as they are typed, so the panel never shows a total its own fields no longer add up to.
function refreshInvoiceTotals(draft, root = document) {
  const { pricing } = readInvoicePreview(draft, root);
  const show = (id, text) => { const el = root.querySelector(id); if (el) el.textContent = text; };
  show("#sxs-invoice-total", pricing.totalCents === null ? previewTotal({ pricing }) : fmtCents(pricing.totalCents));
  show("#sxs-invoice-deposit", previewMoney(pricing.depositCents));
  show("#sxs-invoice-remaining", previewMoney(pricing.remainingCents));
}

function wireInvoicePreview(root = document, draft = null) {
  const location = root.querySelector('[data-invoice-key="location"]');
  const description = root.querySelector('[data-invoice-key="description"]');
  if (location && description) {
    location.addEventListener("input", () => {
      const place = location.value.trim();
      if (place && LOCATION_LINE_RE.test(description.value)) description.value = description.value.replace(LOCATION_LINE_RE, () => `Location: ${place}`);
    });
  }
  if (!draft) return;
  for (const key of ["baseCents", "travelCents", "retainerPercent", "location"]) {
    root.querySelector(`[data-invoice-key="${key}"]`)?.addEventListener("input", () => refreshInvoiceTotals(draft, root));
  }
  for (const el of root.querySelectorAll("[data-addon-key]")) el.addEventListener("input", () => refreshInvoiceTotals(draft, root));
}

function parseCents(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const n = Number(text.replace(/[^0-9.\-]/g, ""));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

function readPreviewField(root, key) {
  const el = root.querySelector(`[data-invoice-key="${key}"]`);
  return el ? String(el.value ?? "").trim() : null;
}

/** Travel after the panel's edits: a typed fee is a line, a cleared fee is no line. */
function reviewedTravel(original, travelCents, location) {
  if (travelCents !== null && travelCents > 0) {
    return { kind: "verified", amountCents: travelCents, place: location || original.place };
  }
  if (original.kind === "verified") return { kind: "none", amountCents: 0, place: original.place };
  if (original.kind === "unknown") return travelCents === 0 ? { kind: "none", amountCents: 0, place: original.place } : original;
  return original;
}

/**
 * The session time after the panel's edits. A golden-hour range was worked
 * out for the original location, so editing the location withdraws it rather
 * than carrying a time calculated for somewhere else.
 */
function reviewedTime(session, location) {
  const detail = session.timeDetail;
  if (!detail || detail.status !== "calculated" || (location || null) === (session.location || null)) {
    return { time: session.time, timeDetail: detail };
  }
  return {
    time: null,
    timeDetail: {
      ...detail, status: "unresolved", start: null, end: null, startUtc: null, endUtc: null, sunset: null,
      sourceLabel: "Golden hour requested — time needs confirmation",
      unresolvedReason: "the location was edited after the time was calculated. Reload the draft to work it out again.",
    },
  };
}

/** The retainer share typed in the panel; anything that is not 0 to 100 keeps the draft's own. */
function reviewedRetainerPercent(raw, pricing) {
  const typed = Number(String(raw ?? "").replace(/[^0-9.]/g, ""));
  return String(raw ?? "").trim() && Number.isFinite(typed) && typed <= 100 ? typed : draftRetainerPercent(pricing);
}

/** The draft as edited in the panel. */
function readInvoicePreview(draft, root = document) {
  const text = key => readPreviewField(root, key) ?? "";
  // A typed price always wins. With none typed, a confirmed base stands; an
  // unconfirmed one is no price at all (null), and the fill leaves it alone.
  // The session line is the package price plus the add-ons field.
  const addOns = reviewedAddOns(draft.pricing, root);
  const addOnCents = addOnsTotalCents(addOns);
  const packageCents = parseCents(text("baseCents")) ?? (basePriceUnconfirmed(draft.pricing) ? null : draft.pricing.baseCents - draftAddOnCents(draft.pricing));
  const baseCents = packageCents === null ? null : packageCents + addOnCents;
  const travel = reviewedTravel(draft.pricing.travel, parseCents(text("travelCents")), text("location"));
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(text("dueDate")) ? text("dueDate") : null;
  const totalCents = baseCents === null || travel.kind === "unknown" ? null : baseCents + (travel.amountCents ?? 0);
  return {
    ...draft,
    session: {
      ...draft.session, itemName: text("itemName") || draft.session.itemName, description: text("description"), location: text("location") || null,
      ...reviewedTime(draft.session, text("location")),
    },
    pricing: {
      ...draft.pricing,
      baseCents,
      packageCents,
      addOns,
      addOnCents,
      travel,
      totalCents,
      retainerPercent: reviewedRetainerPercent(text("retainerPercent"), draft.pricing),
      ...previewSplit(totalCents, reviewedRetainerPercent(text("retainerPercent"), draft.pricing)),
    },
    note: text("note") || draft.note,
    dueDate,
  };
}

/** Whether the panel allows a fill right now: ready drafts always, review drafts once confirmed. */
function invoiceFillAllowed(draft, root = document) {
  if (draft.status === "ready") return true;
  const box = root.querySelector("#sxs-review-confirm");
  return Boolean(box && box.checked);
}
