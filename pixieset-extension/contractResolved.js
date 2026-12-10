// SoloXSnaps → PixiSet Autofill: the server's resolution of a booking, for the
// contract preview. /api/extension/detect-date returns, as `resolved`, the
// same draft /api/extension/invoice-draft builds for the invoice. Reading the
// contract's type, date, time, place and total from it means the two
// documents show one decision; the browser prices nothing when it is present.
// An older API has no `resolved`, and the preview falls back to calcPrice.

const DATE_STATUS_LABELS = {
  confirmed: "confirmed in email",
  proposed: "requested in email, not yet confirmed",
  conflicting: "still open: more than one date is on the table",
  inquiry: "from the inquiry form, not confirmed in email",
  unknown: "not known",
};
const MAX_RESOLVED_CENTS = 10000000;
const MAX_RESOLVED_MESSAGES = 8;
const MAX_MESSAGE_CHARS = 400;
const COUNTY_UNKNOWN_NOTE = "The county could not be determined for this booking. Enter it by hand.";
const UNSETTLED_TOTAL_HINT = "The total is not settled. Enter it once it is agreed.";

// The server's draft, checked field by field before anything is shown or
// filled. A payload that is not a draft is ignored (null), never guessed at.
function normalizeResolved(raw) {
  if (!raw || typeof raw !== "object" || !raw.session || !raw.pricing) return null;
  const session = raw.session, pricing = raw.pricing;
  if (typeof session !== "object" || typeof pricing !== "object" || typeof session.serviceKey !== "string") return null;
  const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const cents = v => (Number.isInteger(v) && v >= 0 && v <= MAX_RESOLVED_CENTS ? v : null);
  const messages = v => (Array.isArray(v) ? v.filter(m => typeof m === "string").slice(0, MAX_RESOLVED_MESSAGES).map(m => m.slice(0, MAX_MESSAGE_CHARS)) : []);
  return {
    serviceKey: text(session.serviceKey, 40),
    date: /^\d{4}-\d{2}-\d{2}$/.test(session.date || "") ? session.date : null,
    dateStatus: DATE_STATUS_LABELS[session.dateStatus] ? session.dateStatus : "unknown",
    time: text(session.time, 60) || null,
    timeStatus: text(session.timeDetail && session.timeDetail.status, 20) || null,
    location: text(session.location, 160) || null,
    county: normalizeCounty(session.county),
    totalCents: cents(pricing.totalCents),
    depositCents: cents(pricing.depositCents),
    reviewReasons: messages(raw.reviewReasons),
    warnings: messages(raw.warnings),
  };
}

// "Marin" and "Marin County" both read "Marin County"; never "County County".
function countyLabel(raw) {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim().replace(/(?:\s+county)+$/i, "");
  return name ? `${name} County` : "";
}

// The county the server resolved from the shoot location. Only a county it
// calls resolved is shown as one; anything else (an older API, locations in
// two counties, a place it does not know) is an empty field with the reason.
function normalizeCounty(raw) {
  const resolved = raw && typeof raw === "object" && raw.status === "resolved" && typeof raw.name === "string";
  const name = resolved ? countyLabel(raw.name.slice(0, 60)) : "";
  if (name) return { name, reason: null };
  const reason = raw && typeof raw === "object" && typeof raw.reason === "string" && raw.reason ? raw.reason.slice(0, MAX_MESSAGE_CHARS) : COUNTY_UNKNOWN_NOTE;
  return { name: "", reason };
}

// The service the contract names. The server's "unknown" is a session the
// rate card does not name: "Photo Session", never a graduation.
function resolvedService(resolved) {
  return resolved.serviceKey === "unknown" ? "other" : resolved.serviceKey;
}

// Contract money from the server's draft, with the retainer the server
// split off its own total (half when an older API sent no split). A total the server would not give stays empty, with its reasons:
// the browser never substitutes a figure of its own for one the server refused.
function priceFromResolved(resolved) {
  const subtotal = resolved.totalCents == null ? null : resolved.totalCents / 100;
  const split = resolved.depositCents != null && resolved.totalCents != null && resolved.depositCents <= resolved.totalCents;
  const deposit = subtotal == null ? null : split ? resolved.depositCents / 100 : subtotal / 2;
  const reasons = resolved.reviewReasons.join(" ");
  return {
    service: resolvedService(resolved), subtotal, deposit, remaining: subtotal == null ? null : subtotal - deposit,
    reviewHint: reasons || (subtotal == null ? UNSETTLED_TOTAL_HINT : null),
    priceNote: resolved.warnings.filter(w => !/due date/i.test(w)).join(" ") || null,
    fromServer: true,
  };
}

const UNCHECKED_THREAD_HINT = "The email thread could not be checked, so no total is filled in. Try again, or enter the agreed total by hand.";

// The contract's money when the thread could not be checked: none. The
// browser does not fall back to its own pricing behind a failed lookup.
function unpricedContract(inq, reviewHint = UNCHECKED_THREAD_HINT) {
  return { service: detectServiceType(inq), subtotal: null, deposit: null, remaining: null, reviewHint, priceNote: null, fromServer: true };
}

const INCOMPATIBLE_STATUS = "The server's answer could not be read by this version of the extension. Nothing is priced.";
const INCOMPATIBLE_HINT = "The server resolved this booking, but this copy of the extension cannot read the result, so no total is filled in. Reload the extension on the browser's extensions page, refresh this tab and open the client again; or enter the agreed total by hand.";

// A server that sent a resolved draft this build cannot read. The details it
// also sent are shown for review, unconfirmed; the browser does not price
// the contract itself behind an answer it could not check.
function incompatibleContractView(inq, d) {
  const inquiry = { ...enrichInquiryFromFacts(inq, d), _dateStatus: "inquiry" };
  return { inquiry, price: unpricedContract(inquiry, INCOMPATIBLE_HINT), status: INCOMPATIBLE_STATUS };
}

// Whether the preview has something flagged that must be ticked off before a
// fill: a reason from the server, or a session date that is not confirmed.
function contractNeedsConfirmation(inq, price) {
  return Boolean(price.fromServer && (price.reviewHint || contractDateNote(inq) || contractTimeNote(inq) || contractCountyNote(inq)));
}

// The inquiry with what the server resolved. Each value keeps its standing:
// a date that was only requested is filled in for review and labelled, never
// hidden as "TBD" and never called confirmed.
function enrichInquiryFromResolved(inq, d, resolved) {
  const legacy = enrichInquiryFromFacts(inq, d);
  return {
    ...legacy,
    _sessionDate: (resolved.date && formatSessionDate(resolved.date)) || legacy._sessionDate,
    _dateStatus: resolved.date ? resolved.dateStatus : (legacy._sessionDate === "TBD" ? "unknown" : "inquiry"),
    // A time the server could not resolve (a bare "golden hour") is not written into a contract.
    _sessionTime: resolved.time || (resolved.timeStatus === "unresolved" ? "TBD" : legacy._sessionTime),
    _timeStatus: resolved.timeStatus,
    _location: resolved.location || legacy._location,
    // The server's location already reads "Name, City": it is written as it stands.
    _locationResolved: Boolean(resolved.location),
    _county: resolved.county,
    _serviceType: resolvedService(resolved),
  };
}

// One line under the title: the service, how the date and time stand, and the total.
function resolvedStatusLine(resolved) {
  const service = resolvedService(resolved);
  const bits = [SERVICE_LABELS[service] || "Photo Session"];
  bits.push(resolved.date ? `date ${DATE_STATUS_LABELS[resolved.dateStatus]}` : "no session date yet");
  if (resolved.time && resolved.timeStatus === "proposed") bits.push("time requested, not yet confirmed");
  bits.push(resolved.totalCents == null ? "total needs review" : `${fmt(resolved.totalCents / 100)} total`);
  return bits.join(" · ");
}

// What to say about the date next to [SESSION_DATE] / [FINAL_DATE], or "" when it is settled.
function contractDateNote(inq) {
  const status = inq._dateStatus;
  if (!status || status === "confirmed") return "";
  if (status === "unknown") return "No session date is known yet. [SESSION_DATE] and [FINAL_DATE] stay TBD until you enter one.";
  return `Session date ${DATE_STATUS_LABELS[status]}. [FINAL_DATE] (balance due) uses the same date: check both before sending.`;
}

const UNCONFIRMED_TIME_NOTES = {
  calculated: "is suggested from sunset and has not been confirmed by the client",
  proposed: "was requested in email and has not been confirmed",
};

// What to say beside [SESSION_TIME] when the time is not an agreed one, or "".
// Ticking the confirmation box is the photographer approving it for this contract.
function contractTimeNote(inq) {
  const standing = UNCONFIRMED_TIME_NOTES[inq._timeStatus];
  if (!standing || !inq._sessionTime || inq._sessionTime === "TBD") return "";
  return `Session time ${inq._sessionTime} ${standing}. Ticking the box below approves it for this contract; change [SESSION_TIME] if another time was agreed.`;
}

// What to say beside [COUNTY], or "" when the server resolved it.
function contractCountyNote(inq) {
  return inq._county && !inq._county.name ? inq._county.reason : "";
}
