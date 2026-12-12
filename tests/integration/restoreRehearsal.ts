import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function roundTrip(table: string, where: string) {
  return `
    create temp table restored_${table} as select * from public.${table} with no data;
    \\copy (select * from public.${table} where ${where}) to '${table}.csv' with csv header
    \\copy restored_${table} from '${table}.csv' with csv header
    do $$ begin
      if not exists (select from restored_${table}) or
        (select jsonb_agg(to_jsonb(r) order by id) from restored_${table} r) is distinct from
        (select jsonb_agg(to_jsonb(r) order by id) from public.${table} r where ${where}) then
        raise exception 'Failed synthetic restore for ${table}';
      end if;
    end $$;
  `;
}

/** Round-trip only this test's IDs. No credentials, snapshots or SQL in diagnostics. */
export function restoreBooking(invoice: string, contract: string) {
  const url = process.env.SUPABASE_TEST_DB_URL;
  if (!url || !/^postgres(?:ql)?:\/\/[\w.:%~-]+@(?:127\.0\.0\.1|localhost):\d+\/\w+$/.test(url)
    || ![invoice,contract].every(id => /^[0-9a-f-]{36}$/.test(id))) throw Error("Expected an isolated local booking");
  const cwd = mkdtempSync(join(tmpdir(), "synthetic-restore-"));
  const env = { ...process.env };
  delete env.PGSERVICE;
  delete env.PGHOSTADDR;
  try {
    const input = [
      "begin isolation level repeatable read;",
      roundTrip("invoices", `id='${invoice}'`),
      roundTrip("payments", `invoice_id='${invoice}'`),
      roundTrip("contracts", `id='${contract}'`),
      roundTrip("contract_signatures", `contract_id='${contract}'`),
      roundTrip("client_galleries", `contract_id='${contract}'`),
      "rollback;",
    ].join("\n");
    const result = spawnSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", url], { cwd, env, input, timeout: 30000 });
    if (result.status !== 0) throw Error("Synthetic booking restore failed");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
