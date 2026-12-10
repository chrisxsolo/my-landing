export interface ArchiveEntry {
  photo_id: string;
  filename: string;
  bytes: number;
}
export interface ArchivePart {
  entries: ArchiveEntry[];
  direct: boolean;
  bytes: number;
}
const encoder = new TextEncoder();
const CRC = new Uint32Array(256).map((_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit++)
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function safeName(name: string) {
  return (name.split(/[\\/]/).pop() || "photo")
    .replace(/[\x00-\x1f\x7f"<>:|?*]/g, "_")
    .slice(0, 180)
    .replace(/^\.+$/, "photo");
}
export function archiveParts(
  input: ArchiveEntry[],
  limit: number,
): ArchivePart[] {
  if (!Number.isSafeInteger(limit) || limit < 1024 || limit > 64 * 1024 ** 2)
    throw new Error("Invalid browser archive limit");
  const used = new Set<string>();
  const parts: ArchivePart[] = [];
  let entries: ArchiveEntry[] = [],
    bytes = 22;
  for (const item of input) {
    if (!Number.isSafeInteger(item.bytes) || item.bytes < 1)
      throw new Error("Invalid photograph size");
    const base = safeName(item.filename),
      dot = base.lastIndexOf(".");
    let name = base,
      number = 2;
    while (used.has(name.toLowerCase())) {
      name =
        dot > 0
          ? `${base.slice(0, dot)} (${number++})${base.slice(dot)}`
          : `${base} (${number++})`;
    }
    used.add(name.toLowerCase());
    const row = { ...item, filename: name },
      size = item.bytes + 92 + 2 * encoder.encode(name).length;
    if (size + 22 > limit) {
      if (entries.length) parts.push({ entries, direct: false, bytes });
      parts.push({ entries: [row], direct: true, bytes: item.bytes });
      entries = [];
      bytes = 22;
      continue;
    }
    if (bytes + size > limit) {
      parts.push({ entries, direct: false, bytes });
      entries = [];
      bytes = 22;
    }
    entries = [...entries, row];
    bytes += size;
  }
  if (entries.length) parts.push({ entries, direct: false, bytes });
  return parts;
}
function record(length: number, signature: number) {
  const bytes = new Uint8Array(length),
    view = new DataView(bytes.buffer);
  view.setUint32(0, signature, true);
  return { bytes, view };
}
function localHeader(name: Uint8Array) {
  const { bytes, view } = record(30, 0x04034b50);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0x0808, true);
  view.setUint16(12, 33, true);
  view.setUint16(26, name.length, true);
  return bytes;
}
function directory(
  name: Uint8Array,
  crc: number,
  size: number,
  offset: number,
) {
  const { bytes, view } = record(46, 0x02014b50);
  view.setUint16(4, 20, true);
  view.setUint16(6, 20, true);
  view.setUint16(8, 0x0808, true);
  view.setUint16(14, 33, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, size, true);
  view.setUint32(24, size, true);
  view.setUint16(28, name.length, true);
  view.setUint32(42, offset, true);
  return bytes;
}
async function readEntry(
  response: Response,
  expected: number,
  signal: AbortSignal,
  collect: (bytes: Uint8Array) => void,
) {
  if (!response.ok || !response.body)
    throw new Error(
      "A photograph could not be downloaded. Prepare this part again for a fresh link.",
    );
  const reader = response.body.getReader();
  let size = 0,
    crc = 0xffffffff;
  try {
    while (true) {
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > expected)
        throw new Error("Photograph size changed. Reopen the download.");
      for (const byte of value) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
      collect(value);
    }
    if (size !== expected)
      throw new Error(
        "Photograph download was incomplete. Prepare this part again.",
      );
    return (crc ^ 0xffffffff) >>> 0;
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}
/** STORE archives preserve original bytes. Only one output part is held at a time. */
export async function buildBrowserArchive(
  part: ArchivePart,
  source: (entry: ArchiveEntry) => Promise<Response>,
  signal: AbortSignal,
  progress: (bytes: number) => void,
) {
  if (part.direct || part.bytes > 64 * 1024 ** 2)
    throw new Error("This photograph should be downloaded directly.");
  const chunks: ArrayBuffer[] = [],
    central: ArrayBuffer[] = [];
  let offset = 0,
    downloaded = 0;
  const append = (bytes: Uint8Array) => {
    chunks.push(new Uint8Array(bytes).buffer);
    offset += bytes.length;
  };
  for (const entry of part.entries) {
    const name = encoder.encode(entry.filename),
      start = offset;
    append(localHeader(name));
    append(name);
    const crc = await readEntry(
      await source(entry),
      entry.bytes,
      signal,
      (bytes) => {
        append(bytes);
        downloaded += bytes.length;
        progress(downloaded);
      },
    );
    const descriptor = record(16, 0x08074b50);
    descriptor.view.setUint32(4, crc, true);
    descriptor.view.setUint32(8, entry.bytes, true);
    descriptor.view.setUint32(12, entry.bytes, true);
    append(descriptor.bytes);
    central.push(
      new Uint8Array(directory(name, crc, entry.bytes, start)).buffer,
      new Uint8Array(name).buffer,
    );
  }
  const start = offset;
  for (const bytes of central) append(new Uint8Array(bytes));
  const end = record(22, 0x06054b50);
  end.view.setUint16(8, part.entries.length, true);
  end.view.setUint16(10, part.entries.length, true);
  end.view.setUint32(12, offset - start, true);
  end.view.setUint32(16, start, true);
  append(end.bytes);
  if (offset !== part.bytes) throw new Error("Archive size validation failed");
  return new Blob(chunks, { type: "application/zip" });
}
