// Server-only: the one row of contract settings. The photographer's name and
// email are typed in by the photographer; nothing here invents them.

import type { SupabaseClient } from "@supabase/supabase-js";
import { CONTRACT_SETTINGS_TABLE } from "./constants";
import { throwContractError } from "./errors";
import { contractSettingsSchema, type ContractSettings } from "./types";

const SETTINGS_ID = 1;
const COLUMNS = "photographer_name,photographer_email,confirmation_emails_enabled,reminders_enabled,sign_within_days";

export async function loadContractSettings(db: SupabaseClient): Promise<ContractSettings> {
  const { data, error } = await db.from(CONTRACT_SETTINGS_TABLE).select(COLUMNS).eq("id", SETTINGS_ID).maybeSingle();
  if (error) throwContractError("load contract settings", error);
  return contractSettingsSchema.parse(data ?? { photographer_name: "", photographer_email: "", confirmation_emails_enabled: false, reminders_enabled: false, sign_within_days: 0 });
}

export async function saveContractSettings(db: SupabaseClient, settings: ContractSettings): Promise<ContractSettings> {
  const { error } = await db.from(CONTRACT_SETTINGS_TABLE).upsert({ id: SETTINGS_ID, ...settings });
  if (error) throwContractError("save contract settings", error);
  return settings;
}
