"use client";
// The Invoices tab: the dashboard, one invoice, or Payment settings.

import { useCallback, useEffect, useRef, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { InvoiceDashboard } from "./InvoiceDashboard";
import { InvoiceEditor } from "./InvoiceEditor";
import { errorMessage, invoicesApi, type InvoiceListResponse } from "./invoicesApi";
import { NewInvoiceDialog } from "./NewInvoiceDialog";
import { PaymentSettingsPanel } from "./PaymentSettingsPanel";
import { PracticeDialog } from "../practice/PracticeDialog";
import { Button, Notice } from "./ui";

type View = { name: "list" } | { name: "invoice"; id: string } | { name: "settings" };

const INVOICE_PARAM = "invoice";
const INVOICE_ID = /^[0-9a-f-]{36}$/i;

function initialView(): View {
  const id = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(INVOICE_PARAM);
  return id && INVOICE_ID.test(id) ? { name: "invoice", id } : { name: "list" };
}

/** Keeps the open invoice in the address, so a reload or a saved link comes back to it. */
function writeInvoiceParam(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(INVOICE_PARAM, id);
  else url.searchParams.delete(INVOICE_PARAM);
  window.history.replaceState(window.history.state, "", url);
}

export default function InvoicesTab({ showToast: parentToast }: { showToast: (msg: string, ok?: boolean) => void }) {
  // The admin page hands down a new toast function on every render; a stable
  // one here keeps the loaders below from re-running each time.
  const latestToast = useRef(parentToast);
  useEffect(() => { latestToast.current = parentToast; });
  const showToast = useCallback((msg: string, ok?: boolean) => latestToast.current(msg, ok), []);
  // This tab only ever mounts in the browser (the admin opens on Home), so the address is there to read.
  const [view, setView] = useState<View>(initialView);
  const openId = view.name === "invoice" ? view.id : null;
  useEffect(() => {
    writeInvoiceParam(openId);
    return () => writeInvoiceParam(null);
  }, [openId]);
  const openInvoice = useCallback((id: string) => setView({ name: "invoice", id }), []);
  const [list, setList] = useState<InvoiceListResponse | null>(null);
  const [creating, setCreating] = useState(false);
  const [practicing, setPracticing] = useState(false);

  const refresh = useCallback(() => {
    invoicesApi.list().then(setList, (failure) => showToast(errorMessage(failure), false));
  }, [showToast]);
  useEffect(refresh, [refresh]);

  const toList = useCallback(() => { setView({ name: "list" }); refresh(); }, [refresh]);
  const toSettings = useCallback(() => setView({ name: "settings" }), []);

  if (view.name === "settings") return <PaymentSettingsPanel onBack={toList} showToast={showToast} />;
  if (view.name === "invoice") return <InvoiceEditor key={view.id} id={view.id} showToast={showToast} onBack={toList} onOpen={openInvoice} onChanged={refresh} onOpenSettings={toSettings} />;
  if (!list) return <p className="py-10 text-center text-sm" style={{ color: T.inkSoft }}>Loading invoices…</p>;
  return (
    <>
      {list.settingsProblems.map((problem) => (
        <div key={problem} className="mb-4"><Notice tone="amber">{problem} <Button small className="ml-2" onClick={toSettings}>Open Payment settings</Button></Notice></div>
      ))}
      <InvoiceDashboard invoices={list.invoices} metrics={list.metrics} exportUrl={invoicesApi.exportUrl} onChanged={refresh} showToast={showToast}
        onOpen={openInvoice} onNew={() => setCreating(true)} onSettings={toSettings} onPractice={() => setPracticing(true)} />
      {practicing && <PracticeDialog kind="invoice" onClose={() => setPracticing(false)} onChanged={refresh} showToast={showToast} onOpen={(id) => { setPracticing(false); openInvoice(id); }} />}
      {creating && <NewInvoiceDialog onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); openInvoice(id); refresh(); }} />}
    </>
  );
}
