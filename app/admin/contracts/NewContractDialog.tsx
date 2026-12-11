"use client";
// Start a contract: from a booking (its details filled in from the booking
// and its invoice) or blank, on a chosen template. Either way the result is a
// draft; nothing is sent.

import { useEffect, useMemo, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import type { ContractTemplateRow } from "@/lib/contracts/types";
import { errorMessage } from "../invoices/invoicesApi";
import { Button, Dialog, Field, inputClass, inputStyle, Notice } from "../invoices/ui";
import { CONTRACT_EXISTS, contractsApi, hasCode, type ContractBookingOption } from "./contractsApi";

const SHOWN = 40;
const AUTOMATIC = "";

function matches(booking: ContractBookingOption, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || [booking.name, booking.email, booking.sessionType].some((text) => text.toLowerCase().includes(needle));
}

function BookingRow({ booking, busy, onPick }: { booking: ContractBookingOption; busy: boolean; onPick: (booking: ContractBookingOption) => void }) {
  const has = [booking.contractNumber !== null && `contract #${booking.contractNumber}`, booking.invoiceNumber !== null && `invoice #${booking.invoiceNumber}`].filter(Boolean);
  return (
    <li>
      <button type="button" disabled={busy} onClick={() => onPick(booking)}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-black/[0.05] disabled:opacity-50">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold" style={{ color: T.ink }}>{booking.name || booking.email}</span>
          <span className="block truncate text-xs" style={{ color: T.inkSoft }}>{[booking.sessionType, booking.dateInMind, booking.email].filter(Boolean).join(" · ")}</span>
        </span>
        {has.length > 0 && <span className="whitespace-nowrap text-right text-xs" style={{ color: T.amber, fontFamily: T.mono }}>has {has.join(", ")}</span>}
      </button>
    </li>
  );
}

function TemplateSelect({ templates, value, onChange }: { templates: ContractTemplateRow[]; value: string; onChange: (id: string) => void }) {
  return (
    <Field label="Template" hint="The wording the draft starts from. You can change it on the draft.">
      {(id) => (
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={inputClass} style={{ ...inputStyle, colorScheme: "light" }}>
          <option value={AUTOMATIC}>Choose automatically for the service</option>
          {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
        </select>
      )}
    </Field>
  );
}

function SecondNotice({ booking, busy, onConfirm, onCancel }: { booking: ContractBookingOption; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Notice tone="amber">
      <p>{booking.name || "This booking"} already has {booking.contractNumber === null ? "a contract" : `contract #${booking.contractNumber}`}. Create a second one anyway?</p>
      <div className="mt-2 flex gap-2">
        <Button small kind="primary" disabled={busy} onClick={onConfirm}>Create a second contract</Button>
        <Button small onClick={onCancel}>Cancel</Button>
      </div>
    </Notice>
  );
}

/** The bookings and active templates to choose from; a failed read is reported once. */
function useChoices(onError: (message: string) => void) {
  const [bookings, setBookings] = useState<ContractBookingOption[] | null>(null);
  const [templates, setTemplates] = useState<ContractTemplateRow[]>([]);
  useEffect(() => {
    contractsApi.bookings().then((result) => setBookings(result.bookings)).catch((failure) => onError(errorMessage(failure)));
    contractsApi.templates().then((result) => setTemplates(result.templates.filter((template) => !template.archived_at))).catch((failure) => onError(errorMessage(failure)));
  }, [onError]);
  return { bookings, templates };
}

export function NewContractDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const { bookings, templates } = useChoices(setError);
  const [templateId, setTemplateId] = useState(AUTOMATIC);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [second, setSecond] = useState<ContractBookingOption | null>(null);
  const shown = useMemo(() => (bookings ?? []).filter((booking) => matches(booking, query)).slice(0, SHOWN), [bookings, query]);

  async function create(booking: ContractBookingOption | null, allowSecond = false) {
    setBusy(true);
    setError(null);
    try {
      onCreated((await contractsApi.create(booking?.id ?? null, templateId || null, allowSecond)).id);
    } catch (failure) {
      if (hasCode(failure, CONTRACT_EXISTS) && booking) setSecond(booking);
      else setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <Dialog title="New contract" onClose={onClose}>
      <div className="space-y-3">
        {error && <Notice tone="red">{error}</Notice>}
        {second && <SecondNotice booking={second} busy={busy} onConfirm={() => void create(second, true)} onCancel={() => setSecond(null)} />}
        <p className="text-sm" style={{ color: T.inkSoft }}>
          Pick a booking and the contract&apos;s fields are filled in from the booking and its invoice. It opens as a draft for you to review. Nothing is sent.
        </p>
        <TemplateSelect templates={templates} value={templateId} onChange={setTemplateId} />
        <input type="search" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search bookings by name or email" aria-label="Search bookings"
          className={inputClass} style={inputStyle} />
        {busy && <p className="text-sm" style={{ color: T.amber }}>Reading the booking and filling in the contract…</p>}
        <ul className="max-h-72 overflow-y-auto">
          {bookings === null && !error && <li className="px-3 py-4 text-sm" style={{ color: T.inkSoft }}>Loading bookings…</li>}
          {shown.map((booking) => <BookingRow key={booking.id} booking={booking} busy={busy} onPick={(picked) => void create(picked)} />)}
          {bookings !== null && !shown.length && <li className="px-3 py-4 text-sm" style={{ color: T.inkSoft }}>No bookings match.</li>}
        </ul>
        <div className="flex justify-between gap-2 pt-2" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
          <Button kind="quiet" onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={() => void create(null)}>Blank contract</Button>
        </div>
      </div>
    </Dialog>
  );
}
