export interface StorageObservation {
  day: string;
  bytes: number;
}
export function monthlyStorageHistory(history: StorageObservation[]) {
  const sorted = [...history].sort((a, b) => a.day.localeCompare(b.day));
  const months = new Map<string, StorageObservation[]>();
  for (const row of sorted)
    months.set(row.day.slice(0, 7), [
      ...(months.get(row.day.slice(0, 7)) ?? []),
      row,
    ]);
  let prior: StorageObservation | undefined;
  return [...months.entries()]
    .map(([month, rows]) => {
      const latest = rows[rows.length - 1];
      const baseline = prior ?? (rows.length > 1 ? rows[0] : undefined);
      prior = latest;
      return {
        month,
        through: latest.day,
        from: baseline?.day ?? null,
        bytes: Number(latest.bytes),
        change: baseline ? Number(latest.bytes) - Number(baseline.bytes) : null,
      };
    })
    .reverse();
}
