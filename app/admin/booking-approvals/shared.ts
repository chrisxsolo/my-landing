import type { CSSProperties } from "react";
import { C } from "@/lib/colors";
import { API, type Approval, type Facts, type Inquiry, type flags } from "@/lib/bookingApprovals/model";
import type { InvoiceDocument } from "@/lib/invoices/document";
import type { InvoiceItemInput, InvoiceScheduleInput } from "@/lib/invoices/types";
import type { rate } from "@/lib/bookingApprovals/pricing";
export const path = "/admin/booking-approvals";
export const href = (id: number) => path + "?inquiry=" + id;
export const labels = {
  review: "Needs review",
  ready: "Ready to send",
  sending: "Sending · check status",
  failed: "Gmail rejected",
  unknown: "Delivery unknown",
  accepted: "Gmail accepted",
};
export type Detail = {
  mode: ReturnType<typeof flags>;
  person: Inquiry;
  row: Approval | null;
  preview: { invoice: InvoiceDocument; contract: string; blockers: string[]; hash: string } | null;
  agreement: { status: string; client_signed_at: string | null; completed_at: string | null; declined_at: string | null } | null;
  gallery: { status: string; client_sessions: { current_status: string } | null } | null;
};
export type Price = {
  stalePrice?: boolean;
  total: number;
  deposit: number;
  card: ReturnType<typeof rate>;
  items: InvoiceItemInput[];
  schedule: InvoiceScheduleInput[];
  tax: number;
  duration: number;
};
export const theme = {
  "--white": C.white,
  "--paper": C.admin.panelSolid,
  "--ink": C.admin.ink,
  "--secondary": C.admin.inkFaint,
  "--line": C.admin.border,
  "--tint": C.admin.inset,
  "--edge": C.admin.controlBorder,
  "--warning": C.admin.red,
  "--success": C.admin.green,
  "--night": C.document.dark,
  "--subtle": C.document.borderStrong,
  "--deep": C.document.inkSoft,
  "--rose": C.admin.redBorder,
  "--mint": C.admin.greenBorder,
} as CSSProperties;
export async function request<T>(suffix: string, body?: unknown): Promise<T> {
  const response = await fetch(API + suffix, {
    cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Booking unavailable. Reload to check its status.");
  return data;
}
export const changed = (stamp: string) =>
  new Date(stamp).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Los_Angeles",
  }) + " PT";
export function initial({ person, row }: Detail): Facts {
  if (row?.facts) return row.facts;
  return {
    name: person.name,
    packageKey: "",
    date: person.session_date ?? "",
    time: "",
    location: person.location || person.school || "",
    county: "",
    extras: {},
    people: Number(person.people) || 1,
    base: null,
    travel: null,
    discount: 0,
    retainer: null,
    balanceDue: null,
    retainerDue: null,
    reason: "",
    notes: "",
    internal: "",
    ...row?.source?.candidate,
  };
}
