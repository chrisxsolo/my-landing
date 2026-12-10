import type { FavoriteList } from "./types";
export type FavoriteExportFormat = "filenames" | "lightroom" | "csv";
export function csvCell(value: string) {
  const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function exportFavorites(
  list: FavoriteList,
  format: FavoriteExportFormat,
) {
  if (format === "csv") {
    const rows = list.items.map((item) =>
      [item.filename, item.note, list.name, list.email].map(csvCell).join(","),
    );
    return ["filename,note,list,email", ...rows].join("\r\n");
  }
  return list.items
    .map((item) => item.filename)
    .join(format === "lightroom" ? ", " : "\n");
}
