const MAX_PIXELS = 100_000_000;
const HEADER_BYTES = 2 * 1024 * 1024;
export interface ImageHeader {
  width: number;
  height: number;
  mime: string;
  capture_date: string | null;
}
export async function inspectBrowserImage(file: Blob): Promise<ImageHeader> {
  const buffer = await file.slice(0, HEADER_BYTES).arrayBuffer();
  const bytes = new Uint8Array(buffer),
    view = new DataView(buffer);
  const ascii = (offset: number, length: number) =>
    String.fromCharCode(...bytes.slice(offset, offset + length));
  let result: ImageHeader | undefined;
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    result = jpegHeader(bytes, view);
  else if (bytes.length >= 24 && ascii(1, 3) === "PNG" && bytes[0] === 137) {
    for (let offset = 8; offset + 12 <= bytes.length;) {
      const length = view.getUint32(offset),
        type = ascii(offset + 4, 4);
      if (type === "acTL")
        throw new Error("Animated photographs are not supported.");
      if (type === "IDAT") break;
      offset += 12 + length;
    }
    result = {
      width: view.getUint32(16),
      height: view.getUint32(20),
      mime: "image/png",
      capture_date: null,
    };
  } else if (
    bytes.length >= 30 &&
    ascii(0, 4) === "RIFF" &&
    ascii(8, 4) === "WEBP"
  ) {
    const type = ascii(12, 4);
    let width = 0,
      height = 0;
    if (type === "VP8X") {
      if (bytes[20] & 2)
        throw new Error("Animated photographs are not supported.");
      width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
      height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
    } else if (type === "VP8L" && bytes[20] === 47) {
      width = 1 + ((bytes[21] | (bytes[22] << 8)) & 16383);
      height =
        1 + (((bytes[22] >> 6) | (bytes[23] << 2) | (bytes[24] << 10)) & 16383);
    } else if (type === "VP8 ") {
      width = view.getUint16(26, true) & 16383;
      height = view.getUint16(28, true) & 16383;
    }
    result = { width, height, mime: "image/webp", capture_date: null };
  }
  if (
    !result?.width ||
    !result.height ||
    result.width * result.height > MAX_PIXELS
  )
    throw new Error(
      "Use a static JPEG, PNG or WebP photograph up to 100 megapixels.",
    );
  return result;
}
function jpegHeader(
  bytes: Uint8Array,
  view: DataView,
): ImageHeader | undefined {
  let capture_date: string | null = null;
  for (let offset = 2; offset + 4 <= bytes.length;) {
    if (bytes[offset++] !== 255) break;
    while (bytes[offset] === 255) offset++;
    const marker = bytes[offset++];
    if (marker === 218 || marker === 217) break;
    if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
    if (offset + 2 > bytes.length) break;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) break;
    if (marker === 225)
      capture_date =
        exifDate(bytes.slice(offset + 2, offset + length)) ?? capture_date;
    if (
      [
        192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
      ].includes(marker) &&
      length >= 8
    )
      return {
        width: view.getUint16(offset + 5),
        height: view.getUint16(offset + 3),
        mime: "image/jpeg",
        capture_date,
      };
    offset += length;
  }
}
function exifDate(bytes: Uint8Array): string | null {
  if (
    String.fromCharCode(...bytes.slice(0, 6)) !== "Exif\0\0" ||
    bytes.length < 14
  )
    return null;
  const v = new DataView(
    bytes.buffer,
    bytes.byteOffset + 6,
    bytes.byteLength - 6,
  );
  const little = v.getUint16(0) === 0x4949;
  const entries = (start: number) => {
    const found = new Map<number, number>();
    if (start < 8 || start + 2 > v.byteLength) return found;
    const count = v.getUint16(start, little);
    for (let i = 0; i < Math.min(count, 256); i++) {
      const p = start + 2 + i * 12;
      if (p + 12 > v.byteLength) break;
      found.set(v.getUint16(p, little), p);
    }
    return found;
  };
  const pointer = entries(v.getUint32(4, little)).get(0x8769);
  if (pointer === undefined) return null;
  const tags = entries(v.getUint32(pointer + 8, little));
  const string = (tag: number) => {
    const p = tags.get(tag);
    if (p === undefined || v.getUint16(p + 2, little) !== 2) return "";
    const count = v.getUint32(p + 4, little),
      start = count <= 4 ? p + 8 : v.getUint32(p + 8, little);
    if (count > 64 || start + count > v.byteLength) return "";
    return String.fromCharCode(
      ...new Uint8Array(v.buffer, v.byteOffset + start, count),
    ).replace(/\0.*$/, "");
  };
  const date = string(0x9003),
    offset = string(0x9011);
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(date);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${/^[+-]\d{2}:\d{2}$/.test(offset) ? offset : "Z"}`;
  return Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString() : null;
}
