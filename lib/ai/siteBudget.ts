import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const AI_PAUSED = "AI paused. This request could exceed the $20 monthly budget or its cost could not be verified.";
const MICROS = 1_000_000;
const LIMIT = 20 * MICROS;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const valid = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= LIMIT;

// Only a fresh reservation authorizes a single outbound HTTP attempt.
// Never infer available funds from a dashboard read or process-local counter.
export async function reserveAi(micros: number): Promise<string | null> {
  if (!valid(micros) || !micros) return null;
  try {
    const { data, error } = await createSupabaseServerClient().rpc("reserve_site_ai", { p_micros: micros });
    if (!error && typeof data === "string" && UUID.test(data)) return data;
    if (error || data !== null) console.error("[ai-budget] Reservation unavailable");
  } catch {
    console.error("[ai-budget] Cannot verify budget");
  }
  return null;
}

// Failure leaves the full amount held, including on ambiguous network errors.
export async function settleAi(id: string, micros: number) {
  try {
    const { data, error } = await createSupabaseServerClient().rpc("settle_site_ai", { p_id: id, p_micros: micros });
    if (!error && data === true) return;
  } catch {
    // Do not log database diagnostics or retry a paid request.
  }
  console.error("[ai-budget] Could not settle reservation");
}

export async function siteBudget() {
  try {
    const { data, error } = await createSupabaseServerClient().rpc("site_ai_month");
    if (!error && data && valid(data.spent) && valid(data.held) && valid(data.spent + data.held)) {
      return { spent: data.spent / MICROS, held: data.held / MICROS, limit: LIMIT / MICROS };
    }
  } catch {
    // Failure is distinct from a month with no usage.
  }
  console.error("[ai-budget] Status unavailable");
  return null;
}
