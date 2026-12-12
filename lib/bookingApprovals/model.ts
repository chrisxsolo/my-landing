import { z } from "zod";
import { MAX_INVOICE_CENTS } from "@/lib/invoices/constants";

export const TABLE = "booking_approvals";
export const API = "/api/admin/booking-approvals";
const money = z.number().int().min(0).max(MAX_INVOICE_CENTS);
const line = (size: number) =>
  z
    .string()
    .trim()
    .max(size)
    .regex(/^[^\r\n]*$/);
export const factsSchema = z.strictObject({
  name: line(200).min(1),
  packageKey: line(100).min(1),
  date: z.iso.date(),
  time: z.iso.time({ precision: -1 }),
  location: line(120).min(1),
  county: line(100).default(""),
  people: z.number().int().min(1).max(100).default(1),
  extras: z.record(z.string().regex(/^[a-zA-Z0-9]+$/), z.number().int().min(1).max(20)).default({}),
  base: money.nullable().default(null),
  travel: money.nullable().default(null),
  discount: money.default(0),
  reason: line(300).default(""),
  retainerDue: z.iso.date().nullable().default(null),
  balanceDue: z.iso.date().nullable().default(null),
  retainer: money.nullable().default(null),
  notes: z.string().max(2000).default(""),
  internal: z.string().max(2000).default(""),
});
export type Facts = z.infer<typeof factsSchema>;
export type Assessment = {
  status: "agreed" | "review" | "changed" | "cancelled" | "proposed" | "manual";
  evidence: { id: string; threadId: string; at: string; direction: string; excerpt: string }[];
  candidate?: Partial<Facts>;
  quoted?: number;
  reason?: string;
};
export interface Source extends Assessment {
  hash: string;
  cursor: string;
  account: string;
  email: string;
}
export interface Approval {
  id: string;
  inquiry_id: number;
  revision: number;
  source: Source | null;
  facts: Facts | null;
  preparation_id: string | null;
  state: "review" | "ready" | "sending" | "unknown" | "failed" | "accepted";
  problem: string;
  synced_at: string | null;
  updated_at: string;
  intent: string | null;
  digest: string | null;
  invoice_id: string | null;
  contract_id: string | null;
  gallery_id: string | null;
  start_at: string | null;
  end_at: string | null;
  total: number | null;
  deposit: number | null;
  issue_date: string | null;
  gmail_id: string | null;
  recipient: string;
  approved_at: string | null;
  attempts: number;
}
export type Inquiry = {
  id: number;
  name: string;
  email: string;
  session_date: string | null;
  location: string | null;
  school: string | null;
  created_at: string;
  people: string | null;
  session_type: string | null;
};
export function flags() {
  const enabled = process.env.BOOKING_APPROVALS === "true";
  const shadow = process.env.BOOKING_SHADOW === "true";
  return {
    enabled,
    shadow,
    auto: enabled && !shadow && process.env.BOOKING_AUTO_PREPARE === "true",
    send: enabled && !shadow && process.env.BOOKING_SEND === "true",
    gallery: process.env.BOOKING_GALLERIES === "true",
  };
}
