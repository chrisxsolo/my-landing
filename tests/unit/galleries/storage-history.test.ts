import { expect, it } from "vitest";
import { monthlyStorageHistory } from "@/lib/galleries/storageHistory";
it("reports only observed changes with dates and does not invent missing history", () => {
  expect(monthlyStorageHistory([])).toEqual([]);
  const result = monthlyStorageHistory([
    { day: "2026-03-20", bytes: 250 },
    { day: "2026-01-15", bytes: 100 },
    { day: "2026-03-01", bytes: 300 },
  ]);
  expect(result).toEqual([
    {
      month: "2026-03",
      from: "2026-01-15",
      through: "2026-03-20",
      bytes: 250,
      change: 150,
    },
    {
      month: "2026-01",
      from: null,
      through: "2026-01-15",
      bytes: 100,
      change: null,
    },
  ]);
  expect(
    monthlyStorageHistory([
      { day: "2026-04-01", bytes: 300 },
      { day: "2026-04-30", bytes: 100 },
    ])[0].change,
  ).toBe(-200);
});
