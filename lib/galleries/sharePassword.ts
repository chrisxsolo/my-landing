import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomInt,
} from "node:crypto";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export function generateCollectionPassword() {
  return Array.from(
    { length: 10 },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join("");
}
function encryptionKey() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret)
    throw new Error("Gallery password encryption is not configured.");
  return createHmac("sha256", secret)
    .update("gallery-email-password:v1")
    .digest();
}
export function sealPassword(galleryId: string, password: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(galleryId));
  const value = Buffer.concat([
    cipher.update(password, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), value]
    .map((part) => part.toString("base64url"))
    .join(".");
}
export function openPassword(galleryId: string, encrypted: string) {
  const [iv, tag, value] = encrypted
    .split(".")
    .map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAAD(Buffer.from(galleryId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(value), decipher.final()]).toString(
    "utf8",
  );
}
