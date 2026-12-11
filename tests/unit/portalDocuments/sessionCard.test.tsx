// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import SessionCard from "@/app/components/session-card";
import { toClientSessionDTO } from "@/lib/clientSessions";
import { sessionRow } from "./fixtures";

afterEach(cleanup);
const session = toClientSessionDTO(sessionRow({ gallery_url: "https://synthetic-studio.pixieset.com/session/" }));
const documents = { invoice: { status: "Paid", action: "View invoice", href: "/invoice/synthetic", nextStep: null }, contract: null, galleryHref: null };

it("preserves an assigned external gallery when native documents are present", () => {
  render(<SessionCard session={{ ...session, documents }} />);
  expect(screen.getByRole("link", { name: "View gallery" }).getAttribute("href")).toBe(session.galleryUrl);
});
it("prefers the verified native gallery over an older external assignment", () => {
  render(<SessionCard session={{ ...session, documents: { ...documents, galleryHref: "/gallery/current" } }} />);
  expect(screen.getByRole("link", { name: "View gallery" }).getAttribute("href")).toBe("/gallery/current");
});
it.each(["/gallery/expired", "https://www.soloxsnaps.com/gallery/expired", "https://soloxsnaps.com/gallery/expired"])("does not revive an unverified native gallery: %s", galleryUrl => {
  render(<SessionCard session={{ ...session, galleryUrl, documents }} />);
  expect(screen.queryByRole("link", { name: "View gallery" })).toBeNull();
});
