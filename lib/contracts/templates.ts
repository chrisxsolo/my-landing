// Server-only: contract templates. A template is never deleted, only
// archived, and the database keeps every earlier wording of it.

import type { SupabaseClient } from "@supabase/supabase-js";
import { CONTRACT_TEMPLATES_TABLE, CONTRACT_TEMPLATE_VERSIONS_TABLE } from "./constants";
import { ContractError, throwContractError } from "./errors";
import { STARTER_TEMPLATE_BODY, STARTER_TEMPLATE_NAME } from "./starterTemplate";
import { normalizeContractText } from "./template";
import type { ContractTemplateInput, ContractTemplateRow, ContractTemplateVersionRow } from "./types";

/** A fixed id, so two first visits at once cannot both add the starter. */
const STARTER_TEMPLATE_ID = "5010f5a5-0000-4000-8000-000000000001";

const cleaned = (input: ContractTemplateInput): ContractTemplateInput => ({ ...input, body: normalizeContractText(input.body) });

/** Adds the photographer's own agreement once, when there is no template at all. */
async function ensureStarterTemplate(db: SupabaseClient): Promise<void> {
  const { count, error } = await db.from(CONTRACT_TEMPLATES_TABLE).select("id", { count: "exact", head: true });
  if (error) throwContractError("count templates", error);
  if (count) return;
  const starter = { id: STARTER_TEMPLATE_ID, name: STARTER_TEMPLATE_NAME, service_keys: [], body: STARTER_TEMPLATE_BODY, countersign_required: true };
  const inserted = await db.from(CONTRACT_TEMPLATES_TABLE).upsert(starter, { onConflict: "id", ignoreDuplicates: true });
  if (inserted.error) throwContractError("add the starter template", inserted.error);
}

/** Every template, archived ones last. */
export async function listTemplates(db: SupabaseClient): Promise<ContractTemplateRow[]> {
  await ensureStarterTemplate(db);
  const { data, error } = await db.from(CONTRACT_TEMPLATES_TABLE).select("*").order("archived_at", { ascending: true, nullsFirst: true }).order("name");
  if (error) throwContractError("list templates", error);
  return (data ?? []) as ContractTemplateRow[];
}

export async function loadTemplate(db: SupabaseClient, id: string): Promise<ContractTemplateRow> {
  const { data, error } = await db.from(CONTRACT_TEMPLATES_TABLE).select("*").eq("id", id).maybeSingle<ContractTemplateRow>();
  if (error) throwContractError("load template", error);
  if (!data) throw new ContractError("contract_template_not_found", 404, "That template was not found.");
  return data;
}

export async function createTemplate(db: SupabaseClient, input: ContractTemplateInput): Promise<ContractTemplateRow> {
  const { data, error } = await db.from(CONTRACT_TEMPLATES_TABLE).insert(cleaned(input)).select("*").single<ContractTemplateRow>();
  if (error) throwContractError("create template", error);
  return data;
}

/** Saves an edit as the next version. A save from a stale editor changes nothing and says so. */
export async function updateTemplate(db: SupabaseClient, id: string, expectedVersion: number, input: ContractTemplateInput): Promise<ContractTemplateRow> {
  const { data, error } = await db.from(CONTRACT_TEMPLATES_TABLE).update(cleaned(input)).eq("id", id).eq("version", expectedVersion).select("*");
  if (error) throwContractError("save template", error);
  if (!data?.length) throw new ContractError("contract_template_conflict", 409, "This template was changed somewhere else. Reload it before saving again.");
  return data[0] as ContractTemplateRow;
}

export async function duplicateTemplate(db: SupabaseClient, id: string): Promise<ContractTemplateRow> {
  const source = await loadTemplate(db, id);
  return createTemplate(db, { name: `${source.name} (copy)`.slice(0, 160), service_keys: source.service_keys, body: source.body, countersign_required: source.countersign_required });
}

export async function setTemplateArchived(db: SupabaseClient, id: string, archived: boolean): Promise<void> {
  const { error } = await db.from(CONTRACT_TEMPLATES_TABLE).update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  if (error) throwContractError("archive template", error);
}

export async function listTemplateVersions(db: SupabaseClient, id: string): Promise<ContractTemplateVersionRow[]> {
  const { data, error } = await db.from(CONTRACT_TEMPLATE_VERSIONS_TABLE).select("*").eq("template_id", id).order("version", { ascending: false });
  if (error) throwContractError("load template versions", error);
  return (data ?? []) as ContractTemplateVersionRow[];
}

/** The template in use for a service: one that names the service, else a general one, else the first. */
export function templateForService(templates: readonly ContractTemplateRow[], serviceKey: string): ContractTemplateRow | null {
  const active = templates.filter((template) => !template.archived_at);
  return active.find((template) => template.service_keys.includes(serviceKey))
    ?? active.find((template) => template.service_keys.length === 0)
    ?? active[0] ?? null;
}
