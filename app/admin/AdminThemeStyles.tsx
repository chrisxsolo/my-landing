import { T } from "./adminTheme";
import { adminLegacyStyles } from "./adminLegacyStyles";

// Themes are explicit surface boundaries, including dialogs portalled to body.
// Never style the paper invoice editor, gallery workspace or public document.
const studio = '[data-admin-theme="studio"]';
const content = `${studio} :where(:not([data-admin-theme="light"], [data-admin-theme="light"] *, [data-invoice-theme="light"], [data-invoice-theme="light"] *))`;
export const adminThemeCss = `
  ${studio} { color: ${T.ink}; color-scheme: light; }
  ${content}::selection { background: ${T.action}; color: ${T.actionText}; }
  ${content}:is(input, textarea)::placeholder { color: ${T.placeholder} !important; opacity: 1 !important; }
  ${content}:is(input, select, textarea) { color-scheme: light; accent-color: ${T.action} !important; }
  ${content}:is(input, select, textarea):not([type="checkbox"]):not([type="radio"]) { border-color: ${T.controlBorder} !important; }
  ${content}:is(input, select, textarea)[aria-invalid="true"] { border-color: ${T.red} !important; }
  ${content}:is(option, optgroup) { background: ${T.panelSolid}; color: ${T.ink}; }
  ${content}:is(a, button, input, select, textarea, summary, [tabindex]):focus-visible {
    outline: 2px solid ${T.action} !important; outline-offset: 3px;
  }
  ${content}:is(a, button):hover { opacity: 1; }
  ${content}:is(a[href]) { text-decoration: underline; text-underline-offset: 3px; }
  ${content}:is(a[href]):not([style*="color:"], .text-white) { color: ${T.link}; }
  ${content}:disabled, ${content}[aria-disabled="true"] {
    opacity: 1 !important; color: ${T.disabled} !important;
    -webkit-text-fill-color: ${T.disabled};
  }
  ${content}:is(button, input, select, textarea):disabled {
    background: ${T.panelSolid} !important; border-color: ${T.controlBorder} !important;
  }
`;

export default function AdminThemeStyles() {
  return <style>{adminLegacyStyles + adminThemeCss}</style>;
}
