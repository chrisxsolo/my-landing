"use client";
// The invoice's lines: add, edit, remove and reorder. Prices are whole cents;
// add-ons can be dropped in at their rate-card price.

import styles from "./invoiceWorkspace.module.css";
import { T } from "./editorTheme";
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
    <li className={styles.itemRow}>
      <div className={styles.itemGrid}>
        <div className={styles.itemDetails}>
          <input aria-label={`${label} item name`} value={item.name} placeholder="Item name (required)" onChange={(event) => onEdit({ name: event.target.value })}
            className={inputClass} style={inputStyle} />
          <textarea aria-label={`${label} description`} rows={item.description ? Math.max(3, item.description.split("\n").length + 1) : 1} value={item.description} placeholder="Item description"
            onChange={(event) => onEdit({ description: event.target.value })} className={`${inputClass} leading-relaxed`} style={inputStyle} />
        </div>
        <label className="min-w-0"><span className="mb-1 block text-xs md:hidden">Qty</span><input aria-label={`${label} quantity`} type="number" min={1} max={MAX_ITEM_QUANTITY} step={1} value={item.quantity}
          onChange={(event) => onEdit({ quantity: clampQuantity(event.target.value) })} className={`${inputClass} text-right tabular-nums`} style={inputStyle} /></label>
        <div><span className="mb-1 block text-xs md:hidden">Price</span><MoneyInput ariaLabel={`${label} unit price`} cents={item.unit_cents} onChange={(cents) => onEdit({ unit_cents: cents })} /></div>
        <p className="pt-3 text-right tabular-nums" style={{ color: discount ? T.green : T.ink }}>
          {discount ? "−" : ""}{formatCents(lineAmountCents(item))}
        </p>
      </div>
      <details className={styles.rowTools}><summary aria-label={`${label} options`} className="cursor-pointer list-none px-2" style={{ color: T.inkSoft }}>···</summary><div className="relative z-10 flex flex-wrap items-center gap-1 p-2" style={{ background: T.panel, border: `1px solid ${T.border}` }}>
        <select aria-label={`${label} type`} value={item.kind} onChange={(event) => onEdit({ kind: event.target.value as InvoiceItemKind })} className="mr-auto max-w-40 p-1 text-xs" style={inputStyle}>
          {INVOICE_ITEM_KINDS.map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
        </select>
        <Button small kind="quiet" disabled={index === 0} aria-label={`Move ${label} up`} onClick={() => onMove(-1)}>↑</Button>
        <Button small kind="quiet" disabled={index === count - 1} aria-label={`Move ${label} down`} onClick={() => onMove(1)}>↓</Button>
        <Button small kind="quiet" aria-label={`Remove ${label}`} onClick={onRemove} style={{ color: T.red }}>Remove</Button>
      </div></details>
    </li>
  );
}

export function InvoiceItemsEditor({ items, serviceKey, onChange }: Props) {
  const addOns = addOnOptionsForService(serviceKey).filter((option) => !items.some((item) => item.catalog_key === option.key));
  const add = (line: InvoiceItemInput) => onChange([...items, line]);
  return (
    <div>
      <div className={`${styles.itemGrid} mb-4 px-5 text-xs font-semibold uppercase tracking-[0.08em] ${styles.columnHeadings}`} style={{ color: T.inkFaint }}>
        <span>Items</span><span>Qty</span><span>Price</span><span className="text-right">Amount</span>
      </div>
      <ul className="space-y-2">
        {items.map((item, index) => (
          <LineRow key={index} item={item} index={index} count={items.length}
            onEdit={(patch) => onChange(replaceAt(items, index, { ...item, ...patch }))}
            onMove={(delta) => onChange(moveBy(items, index, delta))}
            onRemove={() => onChange(removeAt(items, index))} />
        ))}
      </ul>
      <details className="relative mt-5 w-fit"><summary className="cursor-pointer list-none text-base" style={{ color: T.amber }}>⊕ Add Item</summary><div className="absolute left-0 z-20 mt-2 flex w-72 flex-col items-start gap-1 p-3" style={{ background: T.panel, border: `1px solid ${T.border}`, boxShadow: T.shadowHover }}>
        <Button small onClick={() => add(NEW_LINES.custom)}>Custom item</Button>
        <Button small onClick={() => add(NEW_LINES.travel)}>+ Travel fee</Button>
        {addOns.map((option) => (
          <Button key={option.key} small kind="quiet" style={{ border: `1px dashed ${T.border}` }}
            onClick={() => add({ kind: "add_on", catalog_key: option.key, name: option.label, description: "", quantity: 1, unit_cents: option.unitCents })}>
            + {option.label} · {formatCents(option.unitCents)}
          </Button>
        ))}
      </div></details>
    </div>
  );
}
