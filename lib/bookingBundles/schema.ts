import { z } from "zod";
import { contractFieldsSchema } from "@/lib/contracts/types";
import { presetSettingsSchema } from "@/lib/galleries/settings";
import { invoiceFieldsSchema, invoiceItemSchema, invoiceScheduleSchema } from "@/lib/invoices/types";

export const BUNDLE_TABLE = "booking_bundles";
export const PREPARATION_TABLE = "booking_preparations";
export const questionSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/),
  label: z.string().trim().min(1).max(300),
  required: z.boolean(),
});
export const questionsSchema = z.array(questionSchema).max(30)
  .refine((questions) => new Set(questions.map((q) => q.id)).size === questions.length, "Each question needs a unique ID.");
export const bundleSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  package_key: z.string().min(1).max(100),
  template_id: z.string().uuid(),
  retainer_percent: z.number().int().min(1).max(100),
  retainer_due_days: z.number().int().min(0).max(60),
  balance_days_before: z.number().int().min(0).max(365),
  prep_subject: z.string().trim().min(1).max(200).regex(/^[^\r\n]*$/),
  prep_message: z.string().trim().min(1).max(12000),
  questions: questionsSchema,
  gallery_settings: presetSettingsSchema,
});
export type BundleInput = z.infer<typeof bundleSchema>;
export type BundleRow = BundleInput & { id: string; revision: number; created_at: string };
export type Question = z.infer<typeof questionSchema>;
export const reviewSchema = z.strictObject({
  bundle: bundleSchema,
  invoice: z.strictObject({ fields: invoiceFieldsSchema, items: z.array(invoiceItemSchema).min(1).max(40), schedule: z.array(invoiceScheduleSchema).min(1).max(24) }),
  contract: contractFieldsSchema,
});
export type BundleReview = z.infer<typeof reviewSchema>;
export const answersSchema = z.strictObject({
  expected_revision: z.number().int().min(1),
  answers: z.record(z.string().max(60), z.string().trim().max(2000)).refine((answers) => Object.keys(answers).length <= 30),
});
export interface BookingPreparation {
  prep_message: string;
  questions: Question[];
  answers: Record<string, string>;
  submitted_at: string | null;
  revision: number;
}

export function answerProblem(questions: readonly Question[], answers: Record<string, string>): string | null {
  const known = new Set(questions.map((q) => q.id));
  if (Object.keys(answers).some((key) => !known.has(key))) return "The questionnaire changed. Reload this page.";
  const missing = questions.find((q) => q.required && !answers[q.id]?.trim());
  return missing ? `Please answer: ${missing.label}` : null;
}
