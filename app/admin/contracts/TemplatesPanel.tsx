"use client";
// Contract templates: the photographer's own wordings, each with the services
// it is used for. A template is edited, duplicated, archived or restored
// here; it is never deleted.

import { useCallback, useEffect, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import type { ContractTemplateRow } from "@/lib/contracts/types";
import { errorMessage } from "../invoices/invoicesApi";
import { Button, Notice, Panel } from "../invoices/ui";
import { contractsApi, type TemplateListResponse } from "./contractsApi";
import { serviceNames, TemplateEditor } from "./TemplateEditor";

type Mode = { name: "list" } | { name: "new" } | { name: "edit"; id: string };

interface RowActions {
  edit: (id: string) => void;
  duplicate: (id: string) => void;
  setArchived: (id: string, archived: boolean) => void;
}

function TemplateRow({ template, busy, on }: { template: ContractTemplateRow; busy: boolean; on: RowActions }) {
  const archived = template.archived_at !== null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold" style={{ color: archived ? T.inkSoft : T.ink }}>
          {template.name}
          {archived && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em]" style={{ background: T.neutralBg, color: T.inkSoft, border: `1px solid ${T.border}` }}>Archived</span>}
        </p>
        <p className="text-xs" style={{ color: T.inkSoft }}>
          {serviceNames(template.service_keys)} · Version {template.version} · {template.countersign_required ? "Photographer also signs" : "Client signs alone"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button small disabled={busy} onClick={() => on.edit(template.id)}>Edit</Button>
        <Button small disabled={busy} onClick={() => on.duplicate(template.id)}>Duplicate</Button>
        <Button small disabled={busy} onClick={() => on.setArchived(template.id, !archived)}>{archived ? "Restore" : "Archive"}</Button>
      </div>
    </li>
  );
}

function TemplateList({ data, busy, on, onNew, onBack }: { data: TemplateListResponse | null; busy: boolean; on: RowActions; onNew: () => void; onBack: () => void }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="text-xs font-semibold" style={{ color: T.inkSoft }}>← Contracts</button>
          <h2 className="text-3xl" style={{ color: T.ink, fontFamily: T.display }}>Templates</h2>
        </div>
        <Button kind="primary" disabled={!data} onClick={onNew}>New template</Button>
      </div>
      <Notice tone="amber">
        Template wording is yours. This system fills in the fields and collects signatures; it does not check what a contract means in law. Have your templates reviewed by a lawyer before relying on them.
      </Notice>
      <Panel className="!p-0">
        {!data && <p className="px-4 py-10 text-center text-sm" style={{ color: T.inkSoft }}>Loading templates…</p>}
        {data && <ul>{data.templates.map((template) => <TemplateRow key={template.id} template={template} busy={busy} on={on} />)}</ul>}
        {data && !data.templates.length && <p className="px-4 py-10 text-center text-sm" style={{ color: T.inkSoft }}>No templates yet.</p>}
      </Panel>
      <p className="text-xs" style={{ color: T.inkFaint }}>An archived template is not offered for new contracts. Contracts already created from it are not changed.</p>
    </div>
  );
}

export function TemplatesPanel({ onBack, showToast }: { onBack: () => void; showToast: (msg: string, ok?: boolean) => void }) {
  const [data, setData] = useState<TemplateListResponse | null>(null);
  const [mode, setMode] = useState<Mode>({ name: "list" });
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    contractsApi.templates().then(setData, (failure) => showToast(errorMessage(failure), false));
  }, [showToast]);
  useEffect(refresh, [refresh]);

  /** Runs one change to a template, then lists them again. */
  async function change(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await work();
      showToast(done);
      refresh();
    } catch (failure) {
      showToast(errorMessage(failure), false);
    } finally {
      setBusy(false);
    }
  }

  const actions: RowActions = {
    edit: (id) => setMode({ name: "edit", id }),
    duplicate: (id) => void change(() => contractsApi.duplicateTemplate(id), "Template duplicated ✓"),
    setArchived: (id, archived) => void change(() => (archived ? contractsApi.archiveTemplate(id) : contractsApi.restoreTemplate(id)), archived ? "Template archived" : "Template restored ✓"),
  };

  if (mode.name === "list" || !data) return <TemplateList data={data} busy={busy} on={actions} onNew={() => setMode({ name: "new" })} onBack={onBack} />;
  const id = mode.name === "edit" ? mode.id : null;
  return (
    <TemplateEditor key={id ?? "new"} id={id} fields={data.fields} showToast={showToast}
      onBack={() => { setMode({ name: "list" }); refresh(); }}
      onCreated={(created) => { showToast("Template created ✓"); setMode({ name: "edit", id: created }); refresh(); }} />
  );
}
