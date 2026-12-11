"use client";
// Start an invoice: from a booking (priced by the booking resolver) or blank.
// Either way the result is a draft; nothing is sent.

import { useEffect, useMemo, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { errorMessage, InvoiceApiError, invoicesApi, type BookingOption } from "./invoicesApi";
import { Button, Dialog, inputClass, inputStyle, Notice } from "./ui";

const SHOWN = 40;

function matches(booking: BookingOption, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || [booking.name, booking.email, booking.sessionType].some((text) => text.toLowerCase().includes(needle));
}

function BookingRow({ booking, busy, onPick }: { booking: BookingOption; busy: boolean; onPick: (booking: BookingOption) => void }) {
  return (
    <li>
      <button type="button" disabled={busy} onClick={() => onPick(booking)}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-black/[0.05] disabled:opacity-50">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold" style={{ color: T.ink }}>{booking.name || booking.email}</span>
          <span className="block truncate text-xs" style={{ color: T.inkSoft }}>{[booking.sessionType, booking.dateInMind, booking.email].filter(Boolean).join(" · ")}</span>
        </span>
        {booking.invoiceNumber !== null && <span className="whitespace-nowrap text-xs" style={{ color: T.amber, fontFamily: T.mono }}>has #{booking.invoiceNumber}</span>}
      </button>
    </li>
  );
}

export function NewInvoiceDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [bookings, setBookings] = useState<BookingOption[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [second, setSecond] = useState<BookingOption | null>(null);

  useEffect(() => {
    invoicesApi.bookings().then((result) => setBookings(result.bookings)).catch((failure) => setError(errorMessage(failure)));
  }, []);
  const shown = useMemo(() => (bookings ?? []).filter((booking) => matches(booking, query)).slice(0, SHOWN), [bookings, query]);

  async function create(booking: BookingOption | null, allowSecond = false) {
    setBusy(true);
    setError(null);
    try {
      onCreated((await invoicesApi.create(booking?.id ?? null, allowSecond)).id);
    } catch (failure) {
      if (failure instanceof InvoiceApiError && failure.code === "invoice_exists" && booking) setSecond(booking);
      else setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <Dialog title="New invoice" onClose={onClose}>
      <div className="space-y-3">
        {error && <Notice tone="red">{error}</Notice>}
        {second && (
          <Notice tone="amber">
            <p>{second.name || "This booking"} already has invoice #{second.invoiceNumber ?? ""}. Create a second one anyway?</p>
            <div className="mt-2 flex gap-2">
              <Button small kind="primary" disabled={busy} onClick={() => create(second, true)}>Create a second invoice</Button>
              <Button small onClick={() => setSecond(null)}>Cancel</Button>
            </div>
          </Notice>
        )}
        <p className="text-sm" style={{ color: T.inkSoft }}>
          Pick a booking and the invoice is priced from the rate card, the confirmed location and what was agreed in email. It opens as a draft for you to review.
        </p>
        <input type="search" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search bookings by name or email" aria-label="Search bookings"
          className={inputClass} style={inputStyle} />
        {busy && <p className="text-sm" style={{ color: T.amber }}>Reading the booking and pricing the invoice…</p>}
        <ul className="max-h-72 overflow-y-auto">
          {bookings === null && !error && <li className="px-3 py-4 text-sm" style={{ color: T.inkSoft }}>Loading bookings…</li>}
          {shown.map((booking) => <BookingRow key={booking.id} booking={booking} busy={busy} onPick={(picked) => create(picked)} />)}
          {bookings !== null && !shown.length && <li className="px-3 py-4 text-sm" style={{ color: T.inkSoft }}>No bookings match.</li>}
        </ul>
        <div className="flex justify-between gap-2 pt-2" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
          <Button kind="quiet" onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={() => create(null)}>Start a blank invoice</Button>
        </div>
      </div>
    </Dialog>
  );
}
