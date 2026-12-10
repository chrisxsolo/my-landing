"use client";
// The contract editor's state: the contract as the server last returned it,
// the form being edited, and every action, each of which ends by taking the
// server's fresh answer so the screen never shows a guess.

import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage } from "../invoices/invoicesApi";
import { CONTRACT_CONFLICT, contractsApi, hasCode, type ContractDetailResponse } from "./contractsApi";
import { formFromContract, formsDiffer, withVariable, type ContractForm } from "./editorState";

type Toast = (msg: string, ok?: boolean) => void;

export interface ContractEditorState {
  detail: ContractDetailResponse | null;
  form: ContractForm | null;
  dirty: boolean;
  busy: boolean;
  /** True once a save was refused because the contract changed somewhere else. */
  conflict: boolean;
  setFields: (patch: Partial<ContractForm>) => void;
  setVariable: (key: string, value: string) => void;
  discard: () => void;
  save: () => Promise<boolean>;
  /** Runs one server action, then reloads the contract. Resolves false when it failed. */
  act: (work: () => Promise<unknown>, done?: string) => Promise<boolean>;
  reload: () => Promise<void>;
}

/** The contract as the server last returned it, and the form made from it. */
function useLoadedContract(id: string, showToast: Toast) {
  const [detail, setDetail] = useState<ContractDetailResponse | null>(null);
  const [form, setForm] = useState<ContractForm | null>(null);
  const [conflict, setConflict] = useState(false);

  const accept = useCallback((next: ContractDetailResponse) => {
    setDetail(next);
    setForm(formFromContract(next.contract));
    setConflict(false);
  }, []);
  const reload = useCallback(
    () => contractsApi.detail(id).then(accept, (failure: unknown) => showToast(errorMessage(failure), false)),
    [id, accept, showToast],
  );
  useEffect(() => { void reload(); }, [reload]);

  return { detail, form, setForm, conflict, setConflict, accept, reload };
}

export function useContractEditor(id: string, showToast: Toast, onChanged: () => void): ContractEditorState {
  const { detail, form, setForm, conflict, setConflict, accept, reload } = useLoadedContract(id, showToast);
  const [busy, setBusy] = useState(false);
  const saved = useMemo(() => (detail ? formFromContract(detail.contract) : null), [detail]);
  const dirty = !!form && !!saved && formsDiffer(form, saved);

  const run = useCallback(async (work: () => Promise<ContractDetailResponse | unknown>, done?: string, refetch = true): Promise<boolean> => {
    setBusy(true);
    try {
      const result = await work();
      accept(refetch ? await contractsApi.detail(id) : result as ContractDetailResponse);
      if (done) showToast(done);
      onChanged();
      return true;
    } catch (failure) {
      if (hasCode(failure, CONTRACT_CONFLICT)) setConflict(true);
      showToast(errorMessage(failure), false);
      return false;
    } finally {
      setBusy(false);
    }
  }, [id, accept, showToast, onChanged, setConflict]);

  const save = useCallback(async () => {
    if (!detail || !form) return false;
    return run(() => contractsApi.save(id, { expected_revision: detail.contract.revision, fields: form }), "Contract saved ✓", false);
  }, [detail, form, id, run]);

  return {
    detail, form, dirty, busy, conflict, reload, save,
    setFields: (patch) => setForm((current) => (current ? { ...current, ...patch } : current)),
    setVariable: (key, value) => setForm((current) => (current ? withVariable(current, key, value) : current)),
    discard: () => setForm(saved),
    act: (work, done) => run(work, done),
  };
}
