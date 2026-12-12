import { portalScheduleInput } from "@/lib/portalSchedule";
// Helpers for the Blog tab form:
// slug derivation, the "paste a journal entry" parser, and browser-side JPEG
// compression used before photos go to the AI route or to storage.
export function slugify(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }

export function localDateTime(date: Date) {
  return portalScheduleInput(date.toISOString());
}

export function parseJournalEntry(raw: string) {
  const [first, ...lines] = raw.trim().split(/\r?\n/);
  const title = first.trim();
  const dateLine = lines.findIndex(line => line.trim());
  const candidate = lines[dateLine]?.trim() ?? "";
  const match = candidate.match(/^((?:[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{2,4}|\d{1,2}\/\d{1,2}\/\d{2,4}))(?:\s*(?:·|,|at)?\s*(\d{1,2}:\d{2}\s*(?:am|pm)?))?$/i);
  const date = match && new Date(match[1].replace(/(\d)(st|nd|rd|th)/i, "$1") + " " + (match[2] ?? "") + " UTC");
  const valid = date && Number.isFinite(date.getTime());
  const body = lines.filter((_, i) => !valid || i !== dateLine).join("\n").trim();
  return { title, slug: slugify(title), published_at: valid ? date.toISOString().slice(0, 16) : localDateTime(new Date()), body };
}

// Canvas exports only decoded pixels, never the source EXIF, GPS or XMP.
// Decode with orientation first. Fail closed rather than uploading the input.
async function encode(file: File, maxPx: number, quality: number, type: string): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" })
    .catch(() => { throw new Error("Could not read " + file.name + ". Please choose another photo."); });
  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(1, maxPx / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d", { colorSpace: "srgb" });
    if (!context) throw new Error("Photo processing is unavailable. Try another browser.");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
    if (!blob?.size) throw new Error("Could not prepare " + file.name + ". Try a smaller photo.");
    return blob;
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
}

export function compressForAI(file: File, maxPx = 900, quality = 0.75) {
  return encode(file, maxPx, quality, "image/jpeg");
}

export async function prepareLivePhoto(file: File) {
  const type = file.type === "image/jpeg" || file.type === "image/png" ? file.type : "image/webp";
  const bytes = await encode(file, 4608, 0.96, type);
  return new File([bytes], file.name, { type: bytes.type });
}
