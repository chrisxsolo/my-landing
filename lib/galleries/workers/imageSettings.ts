import type { Derivative } from "../types";
const DEFAULT_SIZES: Record<Derivative, number> = {
  fullscreen: 2560,
  preview: 1200,
  thumbnail: 400,
  web: 2048,
};
export function derivativeSizes(): [Derivative, number][] {
  return (Object.entries(DEFAULT_SIZES) as [Derivative, number][]).map(
    ([kind, fallback]) => {
      const name = `GALLERY_${kind.toUpperCase()}_SIZE`;
      const size = Number(process.env[name] ?? fallback);
      if (!Number.isSafeInteger(size) || size < 1 || size > 10000)
        throw new Error(`${name} must be an integer from 1 to 10000`);
      return [kind, size];
    },
  );
}
