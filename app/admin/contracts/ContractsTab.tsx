"use client";
// The Contracts tab: the dashboard, one contract, the templates, or Contract settings.

import { useCallback, useEffect, useRef, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { errorMessage } from "../invoices/invoicesApi";
import { ContractDashboard } from "./ContractDashboard";
import { ContractEditor } from "./ContractEditor";
import { contractsApi, type ContractListResponse } from "./contractsApi";
import { ContractSettingsPanel } from "./ContractSettingsPanel";
import { NewContractDialog } from "./NewContractDialog";
import { PracticeDialog } from "../practice/PracticeDialog";
import { TemplatesPanel } from "./TemplatesPanel";

/** Settings remembers the contract it was opened from, so Back returns there. */
type View = { name: "list" } | { name: "contract"; id: string } | { name: "templates" } | { name: "settings"; from: string | null };

const CONTRACT_PARAM = "contract";
const CONTRACT_ID = /^[0-9a-f-]{36}$/i;

function initialView(): View {
  const id = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(CONTRACT_PARAM);
  return id && CONTRACT_ID.test(id) ? { name: "contract", id } : { name: "list" };
}

/** Keeps the open contract in the address, so a reload or a saved link comes back to it. */
function writeContractParam(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(CONTRACT_PARAM, id);
  else url.searchParams.delete(CONTRACT_PARAM);
  window.history.replaceState(window.history.state, "", url);
}

export default function ContractsTab({ showToast: parentToast }: { showToast: (msg: string, ok?: boolean) => void }) {
  // The admin page hands down a new toast function on every render; a stable
  // one here keeps the loaders below from re-running each time.
  const latestToast = useRef(parentToast);
  useEffect(() => { latestToast.current = parentToast; });
  const showToast = useCallback((msg: string, ok?: boolean) => latestToast.current(msg, ok), []);
  // This tab only ever mounts in the browser (the admin opens on Home), so the address is there to read.
  const [view, setView] = useState<View>(initialView);
  const openId = view.name === "contract" ? view.id : null;
  useEffect(() => {
    writeContractParam(openId);
    return () => writeContractParam(null);
  }, [openId]);
  const openContract = useCallback((id: string) => setView({ name: "contract", id }), []);
  const [list, setList] = useState<ContractListResponse | null>(null);
  const [creating, setCreating] = useState(false);
  const [practicing, setPracticing] = useState(false);

  const refresh = useCallback(() => {
    contractsApi.list().then(setList, (failure) => showToast(errorMessage(failure), false));
  }, [showToast]);
  useEffect(refresh, [refresh]);

  const toList = useCallback(() => { setView({ name: "list" }); refresh(); }, [refresh]);
  const toSettings = useCallback(() => setView({ name: "settings", from: openId }), [openId]);

  if (view.name === "settings") {
    const { from } = view;
    return <ContractSettingsPanel onBack={from ? () => openContract(from) : toList} backLabel={from ? "Back to the contract" : "Contracts"} showToast={showToast} />;
  }
  if (view.name === "templates") return <TemplatesPanel onBack={toList} showToast={showToast} />;
  if (view.name === "contract") {
    return <ContractEditor key={view.id} id={view.id} showToast={showToast} onBack={toList} onChanged={refresh} onOpenSettings={toSettings} onOpen={openContract} />;
  }
  if (!list) return <p className="py-10 text-center text-sm" style={{ color: T.inkSoft }}>Loading contracts…</p>;
  return (
    <>
      <ContractDashboard contracts={list.contracts} metrics={list.metrics} onChanged={refresh} showToast={showToast}
        onOpen={openContract} onNew={() => setCreating(true)} onTemplates={() => setView({ name: "templates" })} onSettings={toSettings} onPractice={() => setPracticing(true)} />
      {practicing && <PracticeDialog kind="contract" onClose={() => setPracticing(false)} onChanged={refresh} showToast={showToast} onOpen={(id) => { setPracticing(false); openContract(id); }} />}
      {creating && <NewContractDialog onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); openContract(id); refresh(); }} />}
    </>
  );
}
