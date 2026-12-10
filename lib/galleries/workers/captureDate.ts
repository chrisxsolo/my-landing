import exif from "exif-reader";
/** Camera wall time is retained for sorting when EXIF supplies no UTC offset. */
export function captureDate(metadata: Buffer | undefined): string | null {
  if (!metadata) return null;
  try {
    const photo = exif(metadata).Photo;
    const date = photo?.DateTimeOriginal;
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return null;
    const offset = /^([+-])(\d{2}):(\d{2})$/.exec(String(photo?.OffsetTimeOriginal ?? ""));
    const minutes = offset && Number(offset[2]) <= 23 && Number(offset[3]) <= 59
      ? (Number(offset[2]) * 60 + Number(offset[3])) * (offset[1] === "+" ? 1 : -1) : 0;
    return new Date(date.getTime() - minutes * 60_000).toISOString();
  } catch (error) {
    console.error("[gallery worker] Could not read optional EXIF capture date", error instanceof Error ? error.message : "Invalid EXIF");
    return null;
  }
}
