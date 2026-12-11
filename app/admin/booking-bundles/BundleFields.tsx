"use client";
import type { BundleInput } from "@/lib/bookingBundles/schema";
import type { BundlePackage } from "@/lib/bookingBundles/catalog";
import type { GalleryPreset } from "@/lib/galleries/presetCatalog";
import { formatCents } from "@/lib/invoices/money";
import { C } from "@/lib/colors";

export const inputClass = "mt-1 block w-full rounded-lg border px-3 py-2 text-sm";
export const inputStyle = { background: C.white, borderColor: C.warmEdge, color: C.ink };
export function BundleFields({ value, onChange, packages, templates, galleries }: { value: BundleInput; onChange: (value: BundleInput) => void; packages: BundlePackage[]; templates: { id: string; name: string }[]; galleries: GalleryPreset[] }) {
  const set = <K extends keyof BundleInput>(key: K, next: BundleInput[K]) => onChange({ ...value, [key]: next });
  const textQuestions = value.questions.map((q) => `${q.required ? "* " : ""}${q.label}`).join("\n");
  return <div className="grid gap-5 md:grid-cols-2">
    <label className="text-sm">Bundle name<input className={inputClass} style={inputStyle} value={value.name} maxLength={100} onChange={(e) => set("name", e.target.value)} /></label>
    <label className="text-sm">Package<select className={inputClass} style={inputStyle} value={value.package_key} onChange={(e) => set("package_key", e.target.value)}>{packages.map((p) => <option key={p.key} value={p.key}>{p.label} · {formatCents(p.cents)}</option>)}</select></label>
    <label className="text-sm">Contract template<select className={inputClass} style={inputStyle} value={value.template_id} onChange={(e) => set("template_id", e.target.value)}><option value="">Choose template</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
    <label className="text-sm">Retainer (%)<input type="number" min={1} max={100} className={inputClass} style={inputStyle} value={value.retainer_percent} onChange={(e) => set("retainer_percent", Number(e.target.value))} /></label>
    <label className="text-sm">Retainer due after preparation (days)<input type="number" min={0} max={60} className={inputClass} style={inputStyle} value={value.retainer_due_days} onChange={(e) => set("retainer_due_days", Number(e.target.value))} /></label>
    <label className="text-sm">Balance due before session (days)<input type="number" min={0} max={365} className={inputClass} style={inputStyle} value={value.balance_days_before} onChange={(e) => set("balance_days_before", Number(e.target.value))} /></label>
    <label className="text-sm md:col-span-2">Preparation email subject<input className={inputClass} style={inputStyle} maxLength={200} value={value.prep_subject} onChange={(e) => set("prep_subject", e.target.value)} /></label>
    <label className="text-sm md:col-span-2">Preparation message<textarea rows={5} maxLength={12000} className={inputClass} style={inputStyle} value={value.prep_message} onChange={(e) => set("prep_message", e.target.value)} /></label>
    <label className="text-sm md:col-span-2">Questionnaire — one question per line; start required questions with *<textarea rows={5} className={inputClass} style={inputStyle} value={textQuestions}
      onChange={(e) => set("questions", e.target.value.split("\n").map((line, index) => ({ id: `q${index + 1}`, label: line.replace(/^\*\s*/, ""), required: line.startsWith("*") })))} /></label>
    <label className="text-sm">Gallery delivery preset<select className={inputClass} style={inputStyle} value="" onChange={(e) => { const preset = galleries.find((g) => g.id === e.target.value); if (preset) set("gallery_settings", preset.settings); }}><option value="">Apply a gallery preset…</option>{galleries.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
    <label className="text-sm">Gallery privacy<select className={inputClass} style={inputStyle} value={value.gallery_settings.privacy} onChange={(e) => set("gallery_settings", { ...value.gallery_settings, privacy: e.target.value as BundleInput["gallery_settings"]["privacy"] })}><option value="client_only">Client only</option><option value="unlisted">Unlisted link</option><option value="public">Public when published</option></select></label>
    <label className="text-sm">Gallery expires after publishing<select className={inputClass} style={inputStyle} value={value.gallery_settings.expiration_policy} onChange={(e) => set("gallery_settings", { ...value.gallery_settings, expiration_policy: e.target.value as BundleInput["gallery_settings"]["expiration_policy"] })}>{["never", "30d", "90d", "6mo", "1y"].map((option) => <option key={option}>{option}</option>)}</select></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.gallery_settings.downloads_enabled} onChange={(e) => set("gallery_settings", { ...value.gallery_settings, downloads_enabled: e.target.checked })} />Enable gallery downloads</label>
  </div>;
}
