import { C } from "./colors";

const D = C.document;
const FONT = "Helvetica,Arial,sans-serif";
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function escapeHtml(value: string): string { return value.replace(/[&<>"']/g, (char) => ESCAPES[char]); }

export function emailParagraphs(message: string): string {
  return message.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)
    .map((part) => `<p style="margin:0 0 20px;font-size:16px;line-height:1.7;color:${D.inkSoft};">${escapeHtml(part).replace(/\n/g, "<br>")}</p>`).join("");
}

export function emailButton(label: string, href: string): string {
  return `<tr><td align="center" style="padding:32px 30px 48px;"><a href="${escapeHtml(href)}" style="display:inline-block;background:${D.dark};color:${D.paperText};font-size:14px;font-weight:700;letter-spacing:1px;text-transform:uppercase;text-decoration:none;padding:20px 32px;">${escapeHtml(label)}</a></td></tr>`;
}

/** Inner HTML is generated and escaped by the document builders, never supplied by a client. */
export function documentEmailShell(business: string, summaryHtml: string, innerHtml: string, footer: string, practiceHtml = ""): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:${D.page};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${D.page};padding:48px 12px;font-family:${FONT};">
<tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${D.panel};">
${practiceHtml}<tr><td align="center" style="padding:36px 30px;font-size:14px;letter-spacing:1.5px;text-transform:uppercase;color:${D.inkSoft};">${escapeHtml(business)}</td></tr>
<tr><td style="padding:0 30px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:${D.inset};padding:28px 20px;color:${D.ink};font-size:16px;line-height:1.8;">${summaryHtml}</td></tr></table></td></tr>
${innerHtml}
<tr><td align="center" style="padding:0 30px 40px;font-size:13px;line-height:1.8;color:${D.inkFaint};">${escapeHtml(business)}<br>${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`;
}
