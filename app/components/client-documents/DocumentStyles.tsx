import { C } from "@/lib/colors";

const D = C.document;
const STYLES = `
.doc-root { min-height:100vh; background:${D.page}; color:${D.ink}; font-family:${D.display}; font-size:16px; line-height:1.6; }
.doc-root * { box-sizing:border-box; }
.doc-root button, .doc-root a, .doc-root input, .doc-root textarea { -webkit-tap-highlight-color:transparent; }
.doc-root :is(button,a,input,textarea,summary):focus-visible { outline:2px solid ${D.accent}; outline-offset:4px; }
.doc-hero { position:relative; height:550px; background:${D.heroFallback}; color:${D.paperText}; text-align:center; }
.doc-hero img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
.doc-hero::after { content:""; position:absolute; inset:0; background:${D.heroOverlay}; }
.doc-brand { position:relative; z-index:1; padding:44px 24px 0; font-size:13px; font-weight:600; letter-spacing:0.16em; text-transform:uppercase; }
.doc-greeting { position:relative; z-index:1; max-width:780px; margin:100px auto 0; padding:0 24px; font-size:30px; font-weight:500; line-height:1.6; }
.doc-greeting strong { display:block; font-weight:700; }
.doc-content { position:relative; width:calc(100% - 48px); max-width:960px; margin:-185px auto 0; padding-bottom:64px; }
.doc-card { background:${D.panel}; padding:48px; margin-bottom:20px; box-shadow:${D.shadow}; }
.doc-summary-head { display:flex; align-items:center; flex-wrap:wrap; gap:14px; margin-bottom:32px; }
.doc-title { font-size:28px; font-weight:500; line-height:1.3; overflow-wrap:anywhere; }
.doc-status { display:inline-flex; align-items:center; border-radius:50px; background:${D.accentBg}; color:${D.accent}; padding:7px 16px; font-size:12px; line-height:1.5; font-weight:600; text-transform:uppercase; }
.doc-status[data-tone="success"] { background:${D.greenBg}; color:${D.green}; }
.doc-status[data-tone="danger"] { background:${D.redBg}; color:${D.red}; }
.doc-status[data-tone="quiet"] { background:${D.inset}; color:${D.inkSoft}; }
.doc-tools { display:flex; gap:12px; margin-left:auto; }
.doc-icon { width:36px; height:40px; display:inline-flex; align-items:center; justify-content:center; color:${D.inkSoft}; cursor:pointer; }
.doc-icon svg { width:24px; height:24px; }
.doc-facts { display:flex; flex-wrap:wrap; gap:28px 40px; margin-bottom:44px; }
.doc-facts dt, .doc-label, .doc-table th { color:${D.inkFaint}; text-transform:uppercase; letter-spacing:0.09em; font-size:11px; font-weight:600; }
.doc-facts dd { margin-top:8px; font-size:16px; }
.doc-payment-summary { padding:24px; margin-bottom:24px; background:${D.inset}; }
.doc-session-summary { margin-bottom:28px; padding-top:4px; }
.doc-session-facts { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:20px; overflow-wrap:anywhere; }
.doc-root .gp-btn { display:inline-flex; align-items:center; justify-content:center; min-height:60px; padding:16px 30px; border:0; border-radius:0; background:${D.dark}; color:${D.paperText}; font-size:14px; font-weight:600; line-height:1.4; letter-spacing:0.1em; text-transform:uppercase; text-decoration:none; cursor:pointer; }
.doc-root .gp-btn:hover:not(:disabled) { background:${D.darkHover}; }
.doc-root .gp-btn:disabled { opacity:.5; cursor:not-allowed; }
.doc-root .gp-ghost { display:inline-flex; align-items:center; justify-content:center; min-height:44px; padding:10px 16px; border:1px solid ${D.border}; border-radius:0; background:${D.panel}; color:${D.inkSoft}; font-size:13px; cursor:pointer; }
.doc-root .gp-input { width:100%; min-height:48px; padding:12px 16px; border:1px solid ${D.border}; border-radius:0; background:${D.panel}; color:${D.ink}; font-size:16px; }
.doc-root .gp-input:focus { border-color:${D.accent}; }
.doc-root .gp-mono { color:${D.inkFaint}; font-family:inherit; font-size:12px; letter-spacing:.06em; text-transform:uppercase; }
.doc-root .gp-display { font-family:inherit; }
.doc-section-title { font-size:21px; font-weight:500; margin-bottom:36px; }
.doc-table { width:100%; border-collapse:collapse; table-layout:fixed; }
.doc-table th { padding:0 0 12px; text-align:right; border-bottom:1px solid ${D.border}; }
.doc-table th:first-child { text-align:left; }
.doc-table td { padding:22px 0; vertical-align:top; border-bottom:1px solid ${D.border}; text-align:right; color:${D.inkSoft}; font-variant-numeric:tabular-nums; }
.doc-table td:first-child { text-align:left; padding-right:28px; color:${D.ink}; overflow-wrap:anywhere; }
.doc-table .doc-item { width:52%; }
.doc-table .doc-qty { width:8%; }
.doc-mobile-description { display:none; }
.doc-description { margin-top:8px; white-space:pre-line; font-size:14px; line-height:1.75; color:${D.inkSoft}; }
.doc-totals { margin:28px 0 0 auto; max-width:300px; }
.doc-totals div { display:flex; justify-content:space-between; gap:20px; padding:8px 0; color:${D.inkSoft}; }
.doc-totals .doc-total-due { color:${D.ink}; font-weight:600; margin-top:8px; }
.doc-note { margin-top:48px; max-width:620px; }
.doc-note p { margin-top:10px; white-space:pre-line; color:${D.inkSoft}; }
.doc-footer { text-align:center; padding:22px 0; font-size:13px; color:${D.inkFaint}; }
.doc-footer a { text-decoration:underline; text-underline-offset:3px; }
.doc-agreement h2 { text-align:center; font-size:30px; font-weight:650; margin-bottom:40px; line-height:1.4; }
.doc-agreement h3 { font-size:24px; font-weight:650; margin:48px 0 30px; }
.doc-agreement p { margin-top:24px; font-size:16px; line-height:1.85; white-space:pre-line; overflow-wrap:anywhere; }
.doc-agreement .doc-bullet { margin-top:8px; padding-left:22px; position:relative; }
.doc-agreement .doc-bullet::before { content:"•"; position:absolute; left:5px; }
.doc-signatures { margin-top:64px; scroll-margin-top:30px; }
.doc-sign-start { display:block; max-width:460px; padding:20px; background:${D.inset}; border-bottom:1px solid ${D.border}; cursor:pointer; list-style:none; color:${D.inkFaint}; }
.doc-sign-start::-webkit-details-marker { display:none; }
.doc-signatures details[open] > summary { margin-bottom:24px; color:${D.ink}; }
.sxs-script { font-family:Georgia,serif; font-style:italic; font-size:30px; }
.doc-checkout { position:fixed; inset:0; z-index:100; overflow-y:auto; overscroll-behavior:contain; background:${D.page}; padding:32px; }
.doc-back { display:inline-flex; align-items:center; gap:16px; min-height:44px; font-size:16px; color:${D.inkSoft}; cursor:pointer; }
.doc-checkout-main { max-width:680px; margin:72px auto; }
.doc-checkout h2 { font-size:30px; font-weight:500; line-height:1.35; margin-bottom:18px; }
.doc-checkout-intro { color:${D.inkSoft}; margin-bottom:40px; }
.doc-payment-options { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; margin:40px 0; }
.doc-payment-choice { position:relative; padding:36px 18px; text-align:center; background:${D.panel}; box-shadow:${D.shadow}; cursor:pointer; border:2px solid transparent; }
.doc-payment-choice:has(:checked) { border-color:${D.dark}; }
.doc-payment-choice input { position:absolute; right:12px; top:12px; width:18px; height:18px; accent-color:${D.dark}; }
.doc-payment-choice strong { display:block; font-size:24px; font-weight:600; margin:18px 0 12px; }
.doc-payment-choice small { color:${D.inkFaint}; font-size:14px; }
.doc-payment-choice:has(:disabled) { opacity:.55; cursor:default; }
.doc-methods { border:1px solid ${D.border}; }
.doc-method-option { display:flex; align-items:center; gap:12px; min-height:68px; padding:18px; cursor:pointer; border-bottom:1px solid ${D.border}; }
.doc-method-option:last-child { border-bottom:0; }
.doc-method-option input { accent-color:${D.dark}; width:16px; height:16px; }
.doc-method-option:has(:checked) { outline:2px solid ${D.accent}; outline-offset:-2px; }
.doc-instructions { background:${D.inset}; padding:24px; margin-top:24px; }
.doc-checkout .doc-card { margin-top:24px; margin-bottom:24px; }
.doc-root .rounded-xl, .doc-root .rounded-lg { border-radius:0; }
@media (max-width:640px) {
 .doc-root:has(.doc-payment-action) .doc-content { padding-bottom:calc(120px + env(safe-area-inset-bottom)); }
 .doc-payment-action { position:fixed; z-index:50; bottom:0; left:0; right:0; padding:12px 14px calc(12px + env(safe-area-inset-bottom)); background:${D.panel}; border-top:1px solid ${D.border}; }
 .doc-payment-summary { padding:18px; }
 .doc-session-facts { grid-template-columns:1fr; gap:16px; }
 .doc-hero { height:410px; }
 .doc-brand { padding-top:30px; }
 .doc-greeting { font-size:23px; margin-top:56px; }
 .doc-content { width:calc(100% - 28px); margin-top:-110px; }
 .doc-card { padding:28px 20px; margin-bottom:14px; }
 .doc-title { font-size:23px; }
 .doc-summary-head { gap:12px; margin-bottom:28px; }
 .doc-tools { gap:4px; }
 .doc-status { font-size:10px; padding:6px 11px; }
 .doc-facts { gap:20px 28px; margin-bottom:28px; }
 .doc-facts dd { font-size:14px; }
 .doc-section-title { font-size:19px; margin-bottom:28px; }
 .doc-table { font-size:13px; }
 .doc-table th { font-size:9px; letter-spacing:.04em; }
 .doc-table td:first-child { padding-right:12px; }
 .doc-table .doc-item { width:45%; }
 .doc-table .doc-qty { width:10%; }
 .doc-description { font-size:14px; }
 .doc-desktop-description { display:none; }
 .doc-mobile-description { display:table-row; }
 .doc-table .doc-mobile-description td { padding:0 0 22px; }
 .doc-table .doc-described-item td { border-bottom:0; padding-bottom:8px; }
 .doc-schedule th:nth-child(3), .doc-schedule td:nth-child(3) { padding:0 8px 12px; }
 .doc-schedule td:nth-child(3) { padding-top:22px; }
 .doc-schedule .doc-status { padding:4px 7px; font-size:9px; }
 .doc-schedule td small { font-size:11px; }
 .doc-agreement h2 { font-size:24px; }
 .doc-agreement h3 { font-size:21px; margin-top:36px; }
 .doc-agreement p { font-size:15px; }
 .doc-checkout { padding:20px 16px; }
 .doc-checkout-main { margin:44px auto; }
 .doc-checkout h2 { font-size:26px; }
 .doc-payment-options { gap:12px; }
 .doc-payment-choice { padding:32px 10px 24px; }
 .doc-payment-choice strong { font-size:22px; }
 .doc-payment-choice small { font-size:12px; }
 .doc-instructions { padding:18px; }
}
@media print {
 .doc-root { background:${D.panel}; }
 .doc-hero, .sxs-no-print, .doc-tools, .doc-footer, .doc-checkout { display:none!important; }
 .doc-content { width:100%; max-width:none; margin:0; padding:0; }
 .doc-card { box-shadow:none; padding:20px 0; margin:0; }
 .doc-agreement p { font-size:11pt; }
 .doc-agreement h3 { break-after:avoid; }
 .doc-table tr { break-inside:avoid; }
}
`;

export function DocumentStyles() { return <style>{STYLES}</style>; }
