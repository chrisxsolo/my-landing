"use client";

import { useEffect } from "react";

const REVEAL = "[data-reveal]";
const ACTIVE = "js-scroll-reveal";
const VISIBLE = "data-visible";

// Only queue content that was offscreen. The initial view and restored scroll
// positions should never blink out while the server markup hydrates.
function onIntersection(entries: IntersectionObserverEntry[], observer: IntersectionObserver) {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) {
      target.setAttribute(VISIBLE, "false");
      continue;
    }
    observer.unobserve(target);
    if (target.getAttribute(VISIBLE) === "false") target.setAttribute(VISIBLE, "true");
  }
}

function watchReveals() {
  const observer = new IntersectionObserver(onIntersection);
  const track = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node.matches(REVEAL)) observer.observe(node);
    node.querySelectorAll(REVEAL).forEach(element => observer.observe(element));
  };

  document.documentElement.classList.add(ACTIVE);
  track(document.body);
  // Public layouts persist across navigation and streamed page updates.
  const mutations = new MutationObserver(records => {
    for (const record of records) record.addedNodes.forEach(track);
  });
  mutations.observe(document.body, { childList: true, subtree: true });

  return () => {
    observer.disconnect();
    mutations.disconnect();
    document.documentElement.classList.remove(ACTIVE);
    document.querySelectorAll(`${REVEAL}[${VISIBLE}]`).forEach(element => element.removeAttribute(VISIBLE));
  };
}

export default function ScrollReveal() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stop: (() => void) | undefined;
    const sync = () => {
      stop?.();
      stop = preference.matches ? undefined : watchReveals();
    };
    sync();
    preference.addEventListener("change", sync);
    return () => {
      preference.removeEventListener("change", sync);
      stop?.();
    };
  }, []);

  return null;
}
