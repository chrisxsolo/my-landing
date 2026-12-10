import { z } from "zod";
import { uuid } from "../security";
const name = z.string().trim().min(1).max(120);
const revision = { expected_revision: z.number().int().nonnegative() };
export const createFavoriteSchema = z
  .object({
    name,
    email: z.union([z.email().max(254), z.literal("")]).optional(),
  })
  .strict();
export const favoriteActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rename"), name, ...revision }).strict(),
  z
    .object({ action: z.literal("set_photo"), photo_id: uuid, ...revision })
    .strict(),
  z
    .object({ action: z.literal("remove_photo"), photo_id: uuid, ...revision })
    .strict(),
  z
    .object({
      action: z.literal("set_note"),
      photo_id: uuid,
      note: z.string().max(2000),
      ...revision,
    })
    .strict(),
  z.object({ action: z.literal("submit"), ...revision }).strict(),
]);
export const adminFavoriteActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reviewed"), ...revision }).strict(),
  z.object({ action: z.literal("lock"), ...revision }).strict(),
  z.object({ action: z.literal("reopen"), ...revision }).strict(),
  z.object({ action: z.literal("create_set"), name, ...revision }).strict(),
]);
