// @vitest-environment jsdom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Home from "@/app/(professional)/page";
import { parseNavConfig } from "@/lib/navConfig";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }),
}));

const settings = vi.hoisted(() => ({ home_final_cta: "" }));
vi.mock("@/lib/professionalData", () => ({
  getPortfolioData: async () => ({ images: [{ image_url: "/custom.jpg", alt: "Graduate waving by Sather Gate" }] }),
  getSiteSettings: async () => settings,
  getBlogPostSummaries: async () => [],
}));

async function renderHome() {
  const page = new DOMParser().parseFromString(renderToStaticMarkup(await Home()), "text/html");
  return page.querySelector("main")!;
}

describe("homepage search and accessibility", () => {
  it("explains the headline in the visible copy and links to planning resources", async () => {
    const main = await renderHome();
    const copy = Array.from(main.querySelectorAll("p"), p => p.textContent).join(" ");
    expect(copy).toMatch(/portraits in natural light/i);
    expect(main.querySelector('p a[href="/bay-area-locations"]')).toBeTruthy();
  });

  it("uses a described closing portrait distinct from selected work by default", async () => {
    const photos = (await renderHome()).querySelectorAll("img");
    const last = photos[photos.length - 1];
    expect(last.alt.trim()).toBeTruthy();
    expect(Array.from(photos).slice(0, -1).map(photo => photo.src)).not.toContain(last.src);
  });

  it("uses the selected photo's own description for a custom banner", async () => {
    settings.home_final_cta = "/custom.jpg";
    try {
      const images = (await renderHome()).querySelectorAll("img");
      expect(images[images.length - 1].alt).toBe("Graduate waving by Sather Gate");
    } finally {
      settings.home_final_cta = "";
    }
  });

  it("links selected work to the matching galleries", async () => {
    const links = (await renderHome()).querySelectorAll("#work a");
    expect(Array.from(links, a => a.getAttribute("href"))).toEqual(expect.arrayContaining([
      "/portfolio/grads", "/portfolio/families", "/portfolio/couples",
    ]));
  });

  it("upgrades saved gallery links without stripping unrelated filters", () => {
    const primary = ["?category=grads", "?category=families", "?category=grads&school=sjsu"]
      .map((query, id) => ({ label: "Saved " + id, href: "/portfolio" + query }));
    expect(parseNavConfig({ primary }).primary.map(item => item.href)).toEqual([
      "/portfolio/grads", "/portfolio/families", "/portfolio?category=grads&school=sjsu",
    ]);
  });
});

describe("legacy portfolio links", () => {
  it.each([
    [{ category: "grads", school: "sjsu" }, "/portfolio/grads?school=sjsu"],
    [{ category: "families", ref: "a&b" }, "/portfolio/families?ref=a%26b"],
  ] as const)("retains additional parameters for %s", async (params, url) => {
    const { default: Portfolio } = await import("@/app/(professional)/portfolio/page");
    await expect(Portfolio({ searchParams: Promise.resolve(params) })).rejects.toMatchObject({
      digest: `NEXT_REDIRECT;replace;${url};308;`,
    });
  });
});
