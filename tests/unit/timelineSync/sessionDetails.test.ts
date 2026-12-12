// Meeting point and gallery link read from a client's thread: what counts,
// and which sessions may receive them. Synthetic fixtures only.
import { describe, expect, it } from "vitest";
import { cleanMeetingPoint, extractGalleryLinks } from "@/lib/emailThreadDetails";
import { galleryLinkFrom, parseMilestoneIndices, type ThreadEntry } from "@/lib/emailTimelineScan";
import type { SyncSession } from "@/lib/timelineSync/plan";
import { mergeSessionPlans, planSessionDetails } from "@/lib/timelineSync/sessionDetails";

const session = (over: Partial<SyncSession> = {}): SyncSession => ({
  id: "s1", client_email: "alex@example.com", client_name: "Alex Example", session_type: "Graduation", session_date: null,
  invoice_status: null, contract_status: null, current_status: "booked", estimated_delivery_date: null,
  meeting_point: null, gallery_url: null, portal_autofill: true, ...over,
});
const details = { meetingPoint: "Front steps of the library", galleryUrl: "https://studio-name.pixieset.com/alex/" };

describe("planSessionDetails", () => {
  it("fills an empty meeting point and gallery link on a new session", () => {
    expect(planSessionDetails(session(), details, true)).toEqual({
      updates: { meeting_point: details.meetingPoint, gallery_url: details.galleryUrl },
      parts: ["meeting point set", "gallery link set"],
    });
  });

  it("never touches a session from before auto-fill", () => {
    expect(planSessionDetails(session({ portal_autofill: false }), details, true).updates).toEqual({});
    expect(planSessionDetails(session({ portal_autofill: undefined }), details, true).updates).toEqual({});
  });

  it("never replaces a value that is already there", () => {
    const filled = session({ meeting_point: "Typed by hand", gallery_url: "https://example.com/mine" });
    expect(planSessionDetails(filled, details, true).updates).toEqual({});
  });

  it("places nothing when the client has several sessions", () => {
    expect(planSessionDetails(session(), details, false).updates).toEqual({});
  });

  it("merges with the rest of a session's plan", () => {
    const merged = mergeSessionPlans({ updates: { current_status: "booked" }, parts: ["stage → booked"] }, planSessionDetails(session(), details, true));
    expect(Object.keys(merged.updates)).toEqual(["current_status", "meeting_point", "gallery_url"]);
    expect(merged.parts).toHaveLength(3);
  });
});

describe("cleanMeetingPoint", () => {
  it("keeps a short plain line", () => {
    expect(cleanMeetingPoint("  Front steps of\n the library ")).toBe("Front steps of the library");
  });

  it("drops anything that is not a short plain line", () => {
    expect(cleanMeetingPoint(null)).toBeNull();
    expect(cleanMeetingPoint(42)).toBeNull();
    expect(cleanMeetingPoint("ok")).toBeNull();
    expect(cleanMeetingPoint("x".repeat(141))).toBeNull();
    expect(cleanMeetingPoint("Meet at https://example.com/map")).toBeNull();
    expect(cleanMeetingPoint("<b>Library</b>")).toBeNull();
    expect(cleanMeetingPoint("ask someone@example.com")).toBeNull();
  });

  it("is applied to the model's reply", () => {
    const raw = JSON.stringify({ meeting_point: "see https://example.com" });
    expect(parseMilestoneIndices(raw, []).meeting_point).toBeNull();
    expect(parseMilestoneIndices(JSON.stringify({ meeting_point: "Library steps" }), []).meeting_point).toBe("Library steps");
  });
});

describe("extractGalleryLinks", () => {
  it("finds a Pixieset collection and this site's galleries, in plain text or HTML", () => {
    const text = `Your photos: https://studio-name.pixieset.com/alexgrad/.
      <a href="https://www.soloxsnaps.com/gallery/alex-grad?utm=x">Open</a>`;
    expect(extractGalleryLinks(text)).toEqual([
      "https://studio-name.pixieset.com/alexgrad/",
      "https://www.soloxsnaps.com/gallery/alex-grad",
    ]);
  });

  it("ignores invoices, contracts, marketing and every other link", () => {
    const text = [
      "https://studio.pixieset.com/invoices/123", "https://www.pixieset.com/", "https://studio-name.pixieset.com",
      "https://www.soloxsnaps.com/invoice/abc", "https://www.soloxsnaps.com/gallery/", "https://evil.example.com/gallery/x",
      "http://studio-name.pixieset.com/alex/", "https://pixieset.com.evil.example/alex/",
    ].join(" ");
    expect(extractGalleryLinks(text)).toEqual([]);
  });
});

describe("galleryLinkFrom", () => {
  const entry = (index: number, direction: string, galleryLinks: string[]): ThreadEntry =>
    ({ index, iso: `2026-11-0${index}T10:00:00.000Z`, direction, subject: "", body: "x", galleryLinks });
  const link = "https://studio-name.pixieset.com/alex/";

  it("takes the link from the delivery email the photographer sent", () => {
    expect(galleryLinkFrom([entry(1, "CLIENT → ME", []), entry(2, "ME → CLIENT", [link])], 2)).toBe(link);
  });

  it("needs a delivery email, and never trusts a link the client sent", () => {
    expect(galleryLinkFrom([entry(1, "ME → CLIENT", [link])], null)).toBeNull();
    expect(galleryLinkFrom([entry(1, "CLIENT → ME", [link])], 1)).toBeNull();
    expect(galleryLinkFrom([entry(1, "ME → CLIENT", [link]), entry(2, "ME → CLIENT", [])], 2)).toBeNull();
  });
});
