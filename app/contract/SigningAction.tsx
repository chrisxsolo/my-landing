"use client";

import { SIGNING_FORM_ID } from "./signingUi";

export function SigningAction() {
  function openSigning() {
    const form = document.getElementById(SIGNING_FORM_ID);
    if (!(form instanceof HTMLDetailsElement)) return;
    form.open = true;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    form.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "start" });
    form.querySelector<HTMLElement>("input:not(:disabled), button:not(:disabled), textarea:not(:disabled)")?.focus({ preventScroll: true });
  }
  return <button type="button" className="gp-btn w-full sxs-no-print" aria-controls={SIGNING_FORM_ID} onClick={openSigning}>Sign contract</button>;
}
