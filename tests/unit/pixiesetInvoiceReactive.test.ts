// The invoice panel reacting to the photographer: the real content scripts in
// jsdom, with the site's own draft builder answering the API calls. Changing
// the date, place, package or start time asks the server again and redraws
// the fields that depend on it; fields typed by hand are kept unless the
// change is what they are worked out from. Every client here is synthetic.

import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
// @ts-expect-error jsdom ships no type declarations; only its documented JSDOM API is used here.
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { buildInvoiceDraft } from "@/lib/invoiceDraft/build";
import { localToInstant } from "@/lib/invoiceDraft/localTime";
import { draftOverridesSchema } from "@/lib/invoiceDraft/overrides";
import { SF_LOCALITY, type SunsetResolution } from "@/lib/invoiceDraft/sunset";
import { NO_FACTS, type InvoiceInquiry, type SessionFacts } from "@/lib/invoiceDraft/types";

const ROOT = path.resolve(__dirname, "../../pixieset-extension");
const SCRIPTS: string[] = JSON.parse(readFileSync(path.join(ROOT, "manifest.json"), "utf8")).content_scripts[0].js;
const LA = "America/Los_Angeles";

const jordan: InvoiceInquiry = {
  id: 9157, name: "Jordan Example", email: "jordan@example.test", school: null, location: "Pier 7", people: "2",
  session_type: "Couples Session", message: "We just got engaged and are interested in your mini session around sunset.", date_in_mind: null, created_at: "2026-12-06T18:09:41Z",
};
const THREAD: SessionFacts = {
  ...NO_FACTS, source: "email", email_status: "read", session_type: "engagement", location: "Pier 7",
  date: "2026-12-17", date_status: "confirmed", time: "golden hour", time_status: "confirmed", package: { status: "selected", minutes: 30, source_message: 1 },
};

function sunset(): SunsetResolution {
  const local = localToInstant("2026-12-17", 16 * 60 + 53, LA);
  if (local.status !== "ok") throw new Error("bad fixture");
  return { status: "resolved", date: "2026-12-17", locality: SF_LOCALITY.name, latitude: SF_LOCALITY.latitude, longitude: SF_LOCALITY.longitude, timeZone: LA, sunsetUtc: local.instant.toISOString(), source: "test sunset" };
}

interface DraftRequest { inquiry_id: number; facts?: SessionFacts; overrides?: Record<string, unknown> }

async function openPanel() {
  const dom = new JSDOM("<body></body>", { url: "https://studio.pixieset.com/invoices/123", runScripts: "outside-only" });
  const win = dom.window as unknown as Record<string, unknown> & { document: Document };
  const requests: DraftRequest[] = [];
  win.chrome = { storage: { local: { get: (_: string, cb: (items: object) => void) => cb({}), set: (_: object, cb?: () => void) => cb?.() } } };
  win.fetch = async (url: string, options: { body?: string } = {}) => {
    const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    if (String(url).endsWith("/api/extension/inquiries")) return json([jordan]);
    const body = JSON.parse(options.body ?? "{}") as DraftRequest;
    requests.push(body);
    const overrides = draftOverridesSchema.parse(body.overrides ?? {});
    return json(JSON.parse(JSON.stringify({ draft: buildInvoiceDraft(jordan, body.facts ?? THREAD, { sunset: sunset(), overrides }), facts: THREAD })));
  };
  const context = dom.getInternalVMContext();
  for (const file of SCRIPTS) new vm.Script(readFileSync(path.join(ROOT, file), "utf8"), { filename: file }).runInContext(context);
  const doc = win.document;
  const settle = async (ready: () => unknown) => {
    for (let i = 0; i < 400 && !ready(); i++) await new Promise((resolve) => setTimeout(resolve, 2));
    if (!ready()) throw new Error("the panel never reached the expected state");
  };
  const field = (key: string) => doc.querySelector(`[data-invoice-key="${key}"]`) as HTMLInputElement;
  const override = (key: string) => doc.querySelector(`[data-override-key="${key}"]`) as HTMLInputElement;
  const text = (id: string) => doc.querySelector(`#${id}`)?.textContent ?? "";
  const fire = (el: Element, type: string) => el.dispatchEvent(new dom.window.Event(type, { bubbles: true }));
  const page = {
    doc, requests, field, override, text,
    panel: () => doc.querySelector("#sxs-panel")?.textContent ?? "",
    /** Typing into one of the reviewed fields. */
    type(el: HTMLInputElement, value: string) { el.value = value; fire(el, "input"); },
    /** Committing a session field, which asks the server again. */
    async change(el: HTMLInputElement, value: string) {
      const before = requests.length;
      el.value = value; fire(el, "input"); fire(el, "change");
      await settle(() => requests.length > before && /Recalculated/.test(text("sxs-date-status")));
    },
    async approveTime() {
      const before = requests.length;
      (doc.querySelector("#sxs-approve-time") as HTMLElement).click();
      await settle(() => requests.length > before && /Recalculated/.test(text("sxs-date-status")));
    },
  };
  vm.runInContext("showPanel()", context);
  await settle(() => doc.querySelector(".sxs-inq-row"));
  (doc.querySelector(".sxs-inq-row") as HTMLElement).click();
  await settle(() => field("description"));
  return page;
}

describe("a suggested time is shown as a suggestion until the photographer approves it", () => {
  it("offers 4:00 pm for a 4:53 pm sunset, unconfirmed and out of the description", async () => {
    const page = await openPanel();
    expect(page.override("startTime").value).toBe("16:00");
    expect(page.panel()).toMatch(/Suggested — not confirmed by the client/);
    expect(page.doc.querySelector("#sxs-approve-time")).not.toBeNull();
    expect(page.field("description").value).toMatch(/\nLocation: Pier 7, San Francisco\nDate: December 17, 2026$/);
  });

  it("writes it into the description, as confirmed, once approved; the thread is not read again", async () => {
    const page = await openPanel();
    await page.approveTime();
    expect(page.requests[1]).toMatchObject({ inquiry_id: 9157, overrides: { startTime: "16:00" } });
    expect(page.requests[1].facts).toEqual(JSON.parse(JSON.stringify(THREAD)));
    expect(page.field("description").value).toMatch(/\nDate: December 17, 2026\nTime: 4:00 pm – 4:30 pm$/);
    expect(page.doc.querySelector("#sxs-approve-time")).toBeNull();
    expect(page.panel()).not.toMatch(/Suggested — not confirmed/);
  });
});

describe("changing a session field recalculates what depends on it and keeps the rest", () => {
  it("a new package changes the name, price, split, description and end time, and keeps a typed note", async () => {
    const page = await openPanel();
    page.type(page.field("note"), "See you at the pier, Jordan.");
    await page.change(page.override("durationMinutes"), "90");
    expect(page.requests[1].overrides).toEqual({ durationMinutes: 90 });
    expect(page.field("itemName").value).toBe("Engagement Session");
    expect(page.field("description").value).toMatch(/^Engagement photography session\./);
    expect(page.text("sxs-invoice-total")).toMatch(/\$650\.00/);
    expect(page.text("sxs-invoice-deposit")).toMatch(/\$325\.00/);
    expect(page.field("note").value).toBe("See you at the pier, Jordan.");
  });

  it("a new place re-prices travel and keeps a base price and description wording typed by hand", async () => {
    const page = await openPanel();
    page.type(page.field("baseCents"), "400");
    page.type(page.field("description"), "A short engagement session by the water.\nLocation: Pier 7, San Francisco\nDate: December 17, 2026");
    await page.change(page.field("location"), "UC Berkeley");
    expect(page.requests[1].overrides).toEqual({ location: "UC Berkeley" });
    expect(page.field("location").value).toBe("UC Berkeley, Berkeley");
    expect(page.field("description").value).toBe("A short engagement session by the water.\nLocation: UC Berkeley, Berkeley\nDate: December 17, 2026");
    expect(page.text("sxs-invoice-total")).toMatch(/\$445\.00/);
    expect(page.text("sxs-invoice-deposit")).toMatch(/\$222\.50/);
    expect(page.text("sxs-invoice-remaining")).toMatch(/\$222\.50/);
  });

  it("a second change is sent with the first, so one override never undoes another", async () => {
    const page = await openPanel();
    await page.change(page.override("durationMinutes"), "90");
    await page.change(page.override("startTime"), "15:30");
    expect(page.requests[2].overrides).toEqual({ durationMinutes: 90, startTime: "15:30" });
    expect(page.field("description").value).toMatch(/\nTime: 3:30 pm – 5:00 pm$/);
    expect(page.field("itemName").value).toBe("Engagement Session");
  });

  it("the retainer percentage and an add-on change the split in the panel, with no call to the server", async () => {
    const page = await openPanel();
    page.type(page.field("retainerPercent"), "30");
    expect([page.text("sxs-invoice-deposit"), page.text("sxs-invoice-remaining")]).toEqual([expect.stringMatching(/\$105\.00/), expect.stringMatching(/\$245\.00/)]);
    page.type(page.doc.querySelector('[data-addon-key="extraOutfit"]') as HTMLInputElement, "2");
    expect(page.text("sxs-invoice-total")).toMatch(/\$500\.00/);
    expect(page.text("sxs-invoice-deposit")).toMatch(/\$150\.00/);
    expect(page.requests).toHaveLength(1);
  });
});
