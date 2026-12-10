// SoloXSnaps → PixiSet Autofill: the charges an invoice is made of. Each
// charge is its own Pixieset line item: the package, every add-on, and the
// travel fee. Nothing is merged into the package's price, and a charge of
// $0 is not a line at all. Money is integer cents throughout.

const TRAVEL_ITEM_NAME = "Travel Fee";
const SESSION_CHARGE_KEY = "session";
const TRAVEL_CHARGE_KEY = "travel";

/** "$1,075.50" → 107550; "350" → 35000; anything that is not an amount → null. */
function centsFromMoneyText(raw) {
  const text = String(raw ?? "").replace(/[\s,$]|USD/gi, "");
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

/** 35000 → "350.00", the form a price field takes. */
function moneyFieldText(cents) {
  return (Number(cents) / 100).toFixed(2);
}

/** The add-on lines of a draft: positive quantities at positive prices only. */
function draftAddOns(pricing) {
  const lines = Array.isArray(pricing.addOns) ? pricing.addOns : [];
  return lines.filter(line => Number.isInteger(line.quantity) && line.quantity > 0 && Number.isInteger(line.unitCents) && line.unitCents > 0);
}

function addOnsTotalCents(lines) {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0);
}

/**
 * The package's own price: the session line without the add-ons, which are
 * charged on their own lines. Null while the price is not confirmed. A draft
 * from an older API lists no add-on lines, and its base is left whole.
 */
function packagePriceCents(pricing) {
  if (pricing.baseCents === null) return null;
  if (Number.isInteger(pricing.packageCents)) return pricing.packageCents;
  return Math.max(0, pricing.baseCents - addOnsTotalCents(draftAddOns(pricing)));
}

/** Every line item the reviewed draft calls for, in invoice order. */
function invoiceCharges(draft) {
  const { session, pricing } = draft;
  const charges = [{
    key: SESSION_CHARGE_KEY, label: "Base package", name: session.itemName, description: session.description || null,
    quantity: session.quantity, unitCents: packagePriceCents(pricing),
  }];
  for (const line of draftAddOns(pricing)) {
    charges.push({ key: `addon:${line.key}`, label: line.label, name: line.label, description: null, quantity: line.quantity, unitCents: line.unitCents });
  }
  const travel = pricing.travel;
  if (travel.kind === "verified" && travel.amountCents > 0) {
    charges.push({
      key: TRAVEL_CHARGE_KEY, label: "Travel fee", name: TRAVEL_ITEM_NAME, description: travel.place ? `Travel to ${travel.place}` : null,
      quantity: 1, unitCents: travel.amountCents,
    });
  }
  return charges;
}

/** What the charges come to, or null while the package price is not confirmed. */
function chargesTotalCents(charges) {
  if (charges.some(charge => charge.unitCents === null)) return null;
  return charges.reduce((sum, charge) => sum + charge.quantity * charge.unitCents, 0);
}
