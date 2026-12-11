// @vitest-environment jsdom
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ScrollReveal from "@/app/components/ScrollReveal";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(reduced = false) {
  const observe = vi.fn();
  const unobserve = vi.fn();
  let report: (entries: Partial<IntersectionObserverEntry>[]) => void;
  const preference = Object.assign(new EventTarget(), { matches: reduced });
  vi.stubGlobal("matchMedia", () => preference);
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) {
      report = entries => callback(entries as IntersectionObserverEntry[], this as unknown as IntersectionObserver);
    }
    observe = observe;
    unobserve = unobserve;
    disconnect() {}
  });
  const view = render(<main><ScrollReveal /><figure data-reveal /></main>);
  const photo = view.container.querySelector("figure")!;
  const intersect = (target: Element, isIntersecting: boolean) => report([{ target, isIntersecting }]);
  return { ...view, photo, observe, unobserve, intersect, preference };
}

it("leaves the first viewport visible without restarting an entrance at hydration", () => {
  const { photo, intersect, unobserve } = mount();
  intersect(photo, true);
  expect(unobserve).toHaveBeenCalledWith(photo);
  expect(photo.hasAttribute("data-visible")).toBe(false);
});

it("fades only on first entry, including content added during navigation", async () => {
  const { container, intersect, observe, unobserve } = mount();
  const section = document.createElement("section");
  const heading = document.createElement("h2");
  heading.setAttribute("data-reveal", "");
  section.append(heading);
  container.append(section);
  await Promise.resolve();
  expect(observe).toHaveBeenCalledWith(heading);
  intersect(heading, false);
  expect(heading.getAttribute("data-visible")).toBe("false");
  intersect(heading, true);
  expect(heading.getAttribute("data-visible")).toBe("true");
  expect(unobserve).toHaveBeenCalledWith(heading);
});

it("never queues reveals for reduced motion", () => {
  expect(mount(true).observe).not.toHaveBeenCalled();
});

it("drops pending visibility styles when leaving the public layout", () => {
  const { photo, intersect, unmount } = mount();
  intersect(photo, false);
  unmount();
  expect(document.documentElement.classList.contains("js-scroll-reveal")).toBe(false);
});

it("clears pending fades immediately when reduced motion is enabled", () => {
  const { photo, intersect, preference } = mount();
  intersect(photo, false);
  preference.matches = true;
  preference.dispatchEvent(new Event("change"));
  expect(photo.hasAttribute("data-visible")).toBe(false);
});
