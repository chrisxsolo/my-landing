"use client";
// The invoice editor's state: the invoice as the server last returned it,
// the form being edited, and every action, each of which ends by taking the
// server's fresh answer so the screen never shows a guess.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { InvoiceFieldsInput, InvoiceItemInput, InvoiceScheduleInput } from "@/lib/invoices/types";
import { checkInvoice, type InvoiceCheck } from "@/lib/invoices/validate";
import { formFromRecord, formsDiffer, withItems, type EditorForm } from "./editorState";
import { errorMessage, invoicesApi, type InvoiceDetailResponse } from "./invoicesApi";

type Toast = (msg: string, ok?: boolean) => void;

export interface InvoiceEditorState {
  detail: InvoiceDetailResponse | null;
  form: EditorForm | null;
  dirty: boolean;
  busy: boolean;
  check: InvoiceCheck | null;
  setFields: (patch: Partial<InvoiceFieldsInput>) => void;
  setItems: (items: InvoiceItemInput[]) => void;
  setSchedule: (schedule: InvoiceScheduleInput[]) => void;
  discard: () => void;
  save: () => Promise<boolean>;
  /** Runs one server action, then reloads the invoice. Resolves false when it failed. */
  act: (work: () => Promise<unknown>, done?: string) => Promise<boolean>;
  reload: () => Promise<void>;
}

export function useInvoiceEditor(id: string, showToast: Toast, onChanged: () => void): InvoiceEditorState {
  const [detail, setDetail] = useState<InvoiceDetailResponse | null>(null);
  const [form, setForm] = useState<EditorForm | null>(null);
  const [busy, setBusy] = useState(false);

  const accept = useCallback((next: InvoiceDetailResponse) => {
    setDetail(next);
    setForm(formFromRecord(next.record));
  }, []);
  const reload = useCallback(async () => {
    try {
      accept(await invoicesApi.detail(id));
    } catch (failure) {
      showToast(errorMessage(failure), false);
    }
  }, [id, accept, showToast]);
  useEffect(() => { void reload(); }, [reload]);

  const saved = useMemo(() => (detail ? formFromRecord(detail.record) : null), [detail]);
  const dirty = !!form && !!saved && formsDiffer(form, saved);
  const check = useMemo(() => {
    if (!detail || !form) return null;
    return dirty ? checkInvoice(form, detail.today) : detail.check;
  }, [detail, form, dirty]);

  const run = useCallback(async (work: () => Promise<InvoiceDetailResponse | unknown>, done?: string, refetch = true): Promise<boolean> => {
    setBusy(true);
    try {
      const result = await work();
      accept(refetch ? await invoicesApi.detail(id) : result as InvoiceDetailResponse);
      if (done) showToast(done);
      onChanged();
      return true;
    } catch (failure) {
      showToast(errorMessage(failure), false);
      return false;
    } finally {
      setBusy(false);
    }
  }, [id, accept, showToast, onChanged]);

  const save = useCallback(async () => {
    if (!detail || !form) return false;
    return run(() => invoicesApi.save(id, { expected_revision: detail.record.invoice.revision, ...form }), "Invoice saved ✓", false);
  }, [detail, form, id, run]);

  return {
    detail, form, dirty, busy, check, reload, save,
    setFields: (patch) => setForm((current) => {
      if (!current) return current;
      const fields = { ...current.fields, ...patch };
      return patch.tax_rate_bps === undefined ? { ...current, fields } : withItems({ ...current, fields: { ...fields, tax_rate_bps: current.fields.tax_rate_bps } }, current.items, patch.tax_rate_bps);
    }),
    setItems: (items) => setForm((current) => (current ? withItems(current, items) : current)),
    setSchedule: (schedule) => setForm((current) => (current ? { ...current, schedule } : current)),
    discard: () => setForm(saved),
    act: (work, done) => run(work, done),
  };
}
