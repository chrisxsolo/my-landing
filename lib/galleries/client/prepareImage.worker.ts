import { C } from "@/lib/colors";
import { inspectBrowserImage } from "./imageHeader";
const SIZES = {
  fullscreen: 2560,
  preview: 1200,
  thumbnail: 400,
  web: 2048,
} as const;
self.onmessage = async (
  event: MessageEvent<{ file: File; sizes?: typeof SIZES }>,
) => {
  let bitmap: ImageBitmap | undefined;
  try {
    const header = await inspectBrowserImage(event.data.file);
    bitmap = await createImageBitmap(event.data.file, {
      imageOrientation: "from-image",
      colorSpaceConversion: "default",
    });
    if (bitmap.width * bitmap.height > 100_000_000)
      throw new Error(
        "This photograph exceeds the 100-megapixel preparation limit.",
      );
    const derivatives: Record<
      string,
      {
        blob: Blob;
        width: number;
        height: number;
        bytes: number;
        checksum: string;
      }
    > = {};
    for (const [kind, longest] of Object.entries(event.data.sizes ?? SIZES)) {
      const scale = Math.min(
        1,
        longest / Math.max(bitmap.width, bitmap.height),
      );
      const width = Math.max(1, Math.round(bitmap.width * scale)),
        height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d", { colorSpace: "srgb" });
      if (!context)
        throw new Error(
          "This browser cannot prepare gallery photographs. Use a current desktop Chrome, Edge, or Firefox.",
        );
      if (kind === "web") {
        context.fillStyle = C.white;
        context.fillRect(0, 0, width, height);
      }
      context.drawImage(bitmap, 0, 0, width, height);
      const type = kind === "web" ? "image/jpeg" : "image/webp";
      const blob = await canvas.convertToBlob({
        type,
        quality: kind === "web" ? 0.9 : kind === "thumbnail" ? 0.8 : 0.85,
      });
      canvas.width = 1;
      canvas.height = 1;
      if (blob.type !== type)
        throw new Error(
          "This browser cannot encode WebP gallery previews. Use a current desktop Chrome, Edge, or Firefox.",
        );
      const hash = await crypto.subtle.digest(
        "SHA-256",
        await blob.arrayBuffer(),
      );
      const checksum = [...new Uint8Array(hash)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      derivatives[kind] = { blob, width, height, bytes: blob.size, checksum };
    }
    self.postMessage({
      width: bitmap.width,
      height: bitmap.height,
      capture_date: header.capture_date,
      derivatives,
    });
  } catch (error) {
    self.postMessage({
      error:
        error instanceof Error
          ? error.message
          : "Photograph preparation failed. Reselect the original to retry.",
    });
  } finally {
    bitmap?.close();
  }
};
