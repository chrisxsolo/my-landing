export interface BulkAction<Row> {
  id: string;
  label: string;
  description: string;
  danger?: boolean;
  requiresReason?: boolean;
  confirmation?: string;
  eligible: (row: Row) => boolean;
  perform: (row: Row, reason: string) => Promise<unknown>;
}

export interface BulkResult {
  succeeded: string[];
  skipped: string[];
  failed: { id: string; message: string }[];
}

/** Use the existing authenticated endpoints, one record at a time. Never retry mutations automatically. */
export async function runBulkAction<Row extends { id: string }>(
  rows: Row[], action: BulkAction<Row>, reason: string,
  onProgress: (done: number, total: number) => void,
): Promise<BulkResult> {
  const eligible = rows.filter(action.eligible);
  let result: BulkResult = { succeeded: [], skipped: rows.filter(row => !action.eligible(row)).map(row => row.id), failed: [] };
  onProgress(0, eligible.length);
  for (const [index, row] of eligible.entries()) {
    try {
      await action.perform(row, reason);
      result = { ...result, succeeded: [...result.succeeded, row.id] };
    } catch (error) {
      console.error(`[bulk:${action.id}] ${row.id}`, error);
      const message = error instanceof Error ? error.message : "Request failed. Check the record before trying again.";
      result = { ...result, failed: [...result.failed, { id: row.id, message }] };
    }
    onProgress(index + 1, eligible.length);
  }
  return result;
}
