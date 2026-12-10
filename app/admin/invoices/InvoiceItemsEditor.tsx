"use client";
// The invoice's lines: add, edit, remove and reorder. Prices are whole cents;
// add-ons can be dropped in at their rate-card price.

import { T } from "@/app/admin/adminTheme";
import { INVOICE_ITEM_KINDS, MAX_ITEM_QUANTITY, type InvoiceItemKind } from "@/lib/invoices/constants";
import { formatCents, lineAmountCents } from "@/lib/invoices/money";
import { addOnOptionsForService } from "@/lib/invoices/rateCard";
import type { InvoiceItemInput } from "@/lib/invoices/types";
import { moveBy, NEW_LINES, removeAt, replaceAt } from "./editorState";
import { Button, inputClass, inputStyle, MoneyInput } from "./ui";

const KIND_LABELS: Record<InvoiceItemKind, string> = { package: "Package", add_on: "Add-on", travel: "Travel", custom: "Other", discount: "Discount" };

interface Props {
  items: InvoiceItemInput[];
  serviceKey: string;
  onChange: (items: InvoiceItemInput[]) => void;
}

function clampQuantity(raw: string): number {
  return Math.max(1, Math.min(MAX_ITEM_QUANTITY, Math.trunc(Number(raw) || 1)));
}

function LineRow({ item, index, count, onEdit, onMove, onRemove }: {
  item: InvoiceItemInput; index: number; count: number;
  onEdit: (patch: Partial<InvoiceItemInput>) => void; onMove: (delta: -1 | 1) => void; onRemove: () => void;
}) {
  const label = `Line ${index + 1}`;
  const discount = item.kind === "discount";
  return (
    <li className="rounded-xl p-3" style={{ background: T.inset, border: `1px solid ${item.name.trim() ? T.border : T.amberBorder}` }}>
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_7rem_4.5rem_7.5rem_6.5rem]">
        <input aria-label={`${label} item name`} value={item.name} placeholder="Item name (required)" onChange={(event) => onEdit({ name: event.target.value })}
          className={`${inputClass} font-semibold`} style={inputStyle} />
        <select aria-label={`${label} type`} value={item.kind} onChange={(event) => onEdit({ kind: event.target.value as InvoiceItemKind })} className={inputClass} style={{ ...inputStyle, colorScheme: "dark" }}>
          {INVOICE_ITEM_KINDS.map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
        </select>
        <input aria-label={`${label} quantity`} type="number" min={1} max={MAX_ITEM_QUANTITY} step={1} value={item.quantity}
          onChange={(event) => onEdit({ quantity: clampQuantity(event.target.value) })} className={`${inputClass} text-right tabular-nums`} style={{ ...inputStyle, fontFamily: T.mono }} />
        <MoneyInput ariaLabel={`${label} unit price`} cents={item.unit_cents} onChange={(cents) => onEdit({ unit_cents: cents })} />
        <p className="self-center text-right text-sm tabular-nums" style={{ color: discount ? T.green : T.ink, fontFamily: T.mono }}>
          {discount ? "−" : ""}{formatCents(lineAmountCents(item))}
        </p>
      </div>
      <textarea aria-label={`${label} description`} rows={2} value={item.description} placeholder="Description shown to the client (optional)"
        onChange={(event) => onEdit({ description: event.target.value })} className={`${inputClass} mt-2 text-xs`} style={inputStyle} />
      <div className="mt-2 flex items-center justify-end gap-1">
        <Button small kind="quiet" disabled={index === 0} aria-label={`Move ${label} up`} onClick={() => onMove(-1)}>↑</Button>
        <Button small kind="quiet" disabled={index === count - 1} aria-label={`Move ${label} down`} onClick={() => onMove(1)}>↓</Button>
        <Button small kind="quiet" aria-label={`Remove ${label}`} onClick={onRemove} style={{ color: T.red }}>Remove</Button>
      </div>
    </li>
  );
}

export function InvoiceItemsEditor({ items, serviceKey, onChange }: Props) {
  const addOns = addOnOptionsForService(serviceKey).filter((option) => !items.some((item) => item.catalog_key === option.key));
  const add = (line: InvoiceItemInput) => onChange([...items, line]);
  return (
    <div>
      <div className="mb-2 hidden grid-cols-[minmax(0,1fr)_7rem_4.5rem_7.5rem_6.5rem] gap-2 px-3 text-[10px] font-black uppercase tracking-[0.14em] md:grid" style={{ color: T.inkFaint }}>
        <span>Item</span><span>Type</span><span className="text-right">Qty</span><span className="text-right">Unit price</span><span className="text-right">Amount</span>
      </div>
      <ul className="space-y-2">
        {items.map((item, index) => (
          <LineRow key={index} item={item} index={index} count={items.length}
            onEdit={(patch) => onChange(replaceAt(items, index, { ...item, ...patch }))}
            onMove={(delta) => onChange(moveBy(items, index, delta))}
            onRemove={() => onChange(removeAt(items, index))} />
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button small onClick={() => add(NEW_LINES.custom)}>+ Line</Button>
        <Button small onClick={() => add(NEW_LINES.travel)}>+ Travel fee</Button>
        <Button small onClick={() => add(NEW_LINES.discount)}>+ Discount</Button>
        {addOns.map((option) => (
          <Button key={option.key} small kind="quiet" style={{ border: `1px dashed ${T.border}` }}
            onClick={() => add({ kind: "add_on", catalog_key: option.key, name: option.label, description: "", quantity: 1, unit_cents: option.unitCents })}>
            + {option.label} · {formatCents(option.unitCents)}
          </Button>
        ))}
      </div>
    </div>
  );
}
