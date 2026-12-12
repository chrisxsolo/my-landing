import { useState } from "react";
import { BUNDLE_PACKAGES } from "@/lib/bookingBundles/catalog";
import { addOnOptionsForService } from "@/lib/invoices/rateCard";
import { formatCents, parseMoneyToCents } from "@/lib/invoices/money";
import type { Facts } from "@/lib/bookingApprovals/model";
import type { Price } from "./shared";
import s from "./approval.module.css";

type Props = { f: Facts; patch: (v: Partial<Facts>) => void; price: Price | null };
function Amount({ label, value, onChange, hint }: { label: string; value: number | null; onChange: (n: number | null) => void; hint?: string }) {
  const [text, setText] = useState(value == null ? "" : (value / 100).toFixed(2));
  return (
    <label>
      {label}
      <input
        inputMode="decimal"
        placeholder={hint || "Use default"}
        value={text}
        aria-invalid={value === -1}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          onChange(next.trim() ? (parseMoneyToCents(next) ?? -1) : null);
        }}
      />
    </label>
  );
}
function Pricing({ f, patch, price }: Props) {
  const pkg = BUNDLE_PACKAGES.find((p) => p.key === f.packageKey);
  const options = addOnOptionsForService(pkg?.service || "");
  const dollars = (amount: number | null | undefined) => (amount == null ? undefined : formatCents(amount));
  return (
    <details>
      <summary>Prices, add-ons and due dates</summary>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Amount key={f.packageKey} label="Base price ($)" value={f.base} hint={dollars(price?.card.base)} onChange={(base) => patch({ base })} />
        <Amount key={f.location} label="Travel ($)" value={f.travel} hint={dollars(price?.card.fee)} onChange={(travel) => patch({ travel })} />
        <Amount label="Discount ($)" value={f.discount || null} hint="$0.00" onChange={(discount) => patch({ discount: discount ?? 0 })} />
        <Amount label="Retainer ($)" value={f.retainer} hint={dollars(price?.deposit)} onChange={(retainer) => patch({ retainer })} />
        <label>
          Retainer due
          <input
            type="date"
            value={f.retainerDue ?? price?.schedule[0]?.due_date ?? ""}
            onChange={(e) => patch({ retainerDue: e.target.value || null })}
          />
        </label>
        <label>
          Balance due
          <input
            type="date"
            value={f.balanceDue ?? price?.schedule.at(-1)?.due_date ?? ""}
            onChange={(e) => patch({ balanceDue: e.target.value || null })}
          />
        </label>
      </div>
      <label className="my-3">
        Reason for override or quote difference
        <input maxLength={300} value={f.reason} onChange={(e) => patch({ reason: e.target.value })} />
      </label>
      <div className="grid gap-x-6 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.key} className="!flex gap-3 items-center justify-between py-1">
            {o.label} · {formatCents(o.unitCents)}
            <input
              type="number"
              min="0"
              max="20"
              className="!w-20 shrink-0"
              value={f.extras[o.key] ?? 0}
              onChange={(e) => {
                const qty = Number(e.target.value);
                const entries = Object.entries({ ...f.extras, [o.key]: qty }).filter(([, n]) => n !== 0);
                patch({ extras: Object.fromEntries(entries) });
              }}
            />
          </label>
        ))}
      </div>
    </details>
  );
}
export function Fields({ f, patch, price }: Props) {
  const [warning, setWarning] = useState("");
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4">
        <label className="col-span-2">
          Client name
          <input value={f.name} onChange={(e) => patch({ name: e.target.value })} />
        </label>
        <label className="col-span-2">
          Session package
          <select
            value={f.packageKey}
            onChange={(e) => {
              if (f.base !== null || f.retainer !== null || Object.keys(f.extras).length)
                setWarning("Package changed. Recheck add-ons, price and retainer. Previous selections were cleared.");
              patch({ packageKey: e.target.value, base: null, retainer: null, extras: {} });
            }}
          >
            <option value="">Choose a package</option>
            {BUNDLE_PACKAGES.map((p) => (
              <option key={p.key} value={p.key}>
                {p.service === "couples" ? "Couples · " : ""}
                {p.label}
                {p.duration ? " · " + p.duration + " min" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Session date
          <input type="date" value={f.date} onChange={(e) => patch({ date: e.target.value })} />
        </label>
        <label>
          Start time (PT)
          <input type="time" value={f.time} onChange={(e) => patch({ time: e.target.value })} />
        </label>
        <label className="col-span-2">
          Location or meeting spot
          <input
            value={f.location}
            onChange={(e) => {
              if (f.travel !== null) setWarning("Location changed. Check the travel charge before saving.");
              patch({ location: e.target.value, travel: null, county: "" });
            }}
          />
        </label>
      </div>
      {warning && <p className={s.warn}>{warning}</p>}
      <Pricing key={f.packageKey} f={f} patch={patch} price={price} />
      <details>
        <summary>Group size, county and notes</summary>
        <div className="grid grid-cols-2 gap-3">
          <label>
            People
            <input type="number" min={1} max={100} value={f.people} onChange={(e) => patch({ people: Number(e.target.value) })} />
          </label>
          <label>
            County if unknown
            <input value={f.county} placeholder={price?.card.county || "County"} onChange={(e) => patch({ county: e.target.value })} />
          </label>
          <label>
            Invoice note
            <textarea value={f.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </label>
          <label>
            Internal note
            <textarea value={f.internal} onChange={(e) => patch({ internal: e.target.value })} />
          </label>
        </div>
      </details>
    </>
  );
}
