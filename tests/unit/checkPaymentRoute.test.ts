// Route-level tests for /api/check-payment with Gmail, Claude, and Supabase
// mocked. The key invariant: an unparseable model response is a 502
// application error and writes NOTHING — it must never become "unpaid".
import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildPaymentReportNotice } from "@/lib/invoices/paymentReportNotifications";

const mocks = vi.hoisted(() => ({
  claudeText: "",
  claudeError: null as Error | null,
  claudeUserContent: "",
  searchQueries: [] as string[],
  // What every Gmail search finds, by message id.
  searchIds: ["msg1"] as string[],
  updates: [] as { table: string; values: Record<string, unknown> }[],
  conditionalUpdates: [] as { table: string; values: Record<string, unknown> }[],
  upserts: [] as { table: string; values: Record<string, unknown> }[],
  inserts: [] as { table: string; values: Record<string, unknown> }[],
  existingRows: {} as Record<string, { id: number }[]>,
  autoConfirm: [] as { scope: unknown }[],
  // What automatic confirmation returns, call by call (default: nothing confirmed).
  confirmed: [] as { stagingId: number; inquiryId: number; clientName: string; amountCents: number }[][],
}));

vi.mock("@/lib/requireAdmin", () => ({ requireAdmin: () => null }));
vi.mock("@/lib/gmailTokens", () => ({ getValidTokens: async () => ({ access_token: "test-token" }) }));
vi.mock("@/lib/supabaseServer", () => ({
  createSupabaseServerClient: () => ({
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({
        eq: () => {
          // The "only when missing" deposit-date write is tracked separately.
          const settle = (list: typeof mocks.updates) => { list.push({ table, values }); return { error: null }; };
          return {
            is: async () => settle(mocks.conditionalUpdates),
            then: (ok: (v: { error: null }) => unknown) => Promise.resolve(settle(mocks.updates)).then(ok),
          };
        },
      }),
      upsert: async (values: Record<string, unknown>) => {
        mocks.upserts.push({ table, values });
        return { error: null };
      },
      insert: async (values: Record<string, unknown>) => {
        mocks.inserts.push({ table, values });
        return { error: null };
      },
      select: () => {
        const chain = {
          eq: () => chain,
          limit: async () => ({ data: mocks.existingRows[table] ?? [], error: null }),
        };
        return chain;
      },
    }),
  }),
}));
vi.mock("@/lib/paymentAutoConfirm", () => ({
  autoConfirmStaged: async (_client: unknown, scope: unknown) => {
    mocks.autoConfirm.push({ scope });
    return { confirmed: mocks.confirmed.shift() ?? [], needsReview: 0, incomplete: [], failed: [], portalAmbiguous: [] };
  },
}));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class MockAnthropic {
    messages = {
      create: async (args: { messages: { content: string }[] }) => {
        if (mocks.claudeError) throw mocks.claudeError;
        mocks.claudeUserContent = args.messages[0]?.content ?? "";
        return { content: [{ type: "text", text: mocks.claudeText }] };
      },
    };
  },
}));

// The studio's own email about a client's payment report, exactly as it is built.
const REPORT_NOTICE = buildPaymentReportNotice(
  {
    id: "44444444-4444-4444-8444-444444444444", invoice_id: "11111111-1111-4111-8111-111111111111", idempotency_key: "33333333-3333-4333-8333-333333333333",
    method: "venmo", amount_cents: 20000, payer_name: "Jane Doe", reference: "", status: "pending", reported_at: "2027-03-10T20:05:00Z", reviewed_at: null,
    reviewed_by: null, review_note: null, payment_id: null, notification_status: "sending", notification_attempts: 1,
    notification_next_attempt_at: "2027-03-10T20:05:00Z", notification_lease_until: null, notification_sent_at: null, notification_provider_id: null, notification_error: null,
  },
  { id: "11111111-1111-4111-8111-111111111111", invoice_number: 2001, client_name: "Jane Doe" },
);

const PLAIN_BODY = Buffer.from("Hi Chris! I just sent the deposit via Venmo — $200.", "utf-8")
  .toString("base64").replace(/\+/g, "-").replace(/\//g, "_");

vi.stubGlobal("fetch", async (url: string | URL) => {
  const u = String(url);
  if (u.includes("/messages/msg1")) {
    return Response.json({
      payload: {
        mimeType: "text/plain",
        headers: [
          { name: "From", value: "Jane Doe <jane@example.com>" },
          { name: "Subject", value: "Deposit sent!" },
        ],
        body: { data: PLAIN_BODY },
      },
    });
  }
  if (u.includes("/messages/notice1")) {
    return Response.json({
      payload: {
        mimeType: "text/plain",
        headers: [
          { name: "From", value: "SoloXSnaps <hello@soloxsnaps.com>" },
          { name: "Subject", value: REPORT_NOTICE.subject },
        ],
        body: { data: Buffer.from(REPORT_NOTICE.text, "utf-8").toString("base64url") },
      },
    });
  }
  if (u.includes("/messages?q=")) {
    mocks.searchQueries.push(decodeURIComponent(u.split("?q=")[1].split("&")[0]));
    return Response.json({ messages: mocks.searchIds.map((id) => ({ id })) });
  }
  return new Response("not found", { status: 404 });
});

async function callRoute() {
  const { POST } = await import("@/app/api/check-payment/route");
  const req = new NextRequest("http://localhost/api/check-payment", {
    method: "POST",
    body: JSON.stringify({ inquiry_id: "42", email: "jane@example.com", name: "Jane Doe" }),
  });
  return POST(req);
}

beforeEach(() => {
  mocks.claudeText = "";
  mocks.claudeError = null;
  mocks.claudeUserContent = "";
  mocks.searchQueries.length = 0;
  mocks.searchIds = ["msg1"];
  mocks.updates.length = 0;
  mocks.conditionalUpdates.length = 0;
  mocks.upserts.length = 0;
  mocks.inserts.length = 0;
  mocks.existingRows = {};
  mocks.autoConfirm.length = 0;
  mocks.confirmed.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/check-payment", () => {
  it("never reads the studio's own payment-report notice as evidence of a payment", async () => {
    // The only thing in the inbox about this client is the notice: a client's unverified claim, relayed by this site.
    mocks.searchIds = ["notice1"];
    mocks.claudeText = '{"paid": true, "amount": "$200", "method": "Venmo", "note": "Client reported a Venmo payment"}';
    const res = await callRoute();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toMatchObject({ paid: false, note: "No readable email content found." });
    expect(mocks.claudeUserContent).toBe("");
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.upserts).toHaveLength(0);
    expect(mocks.inserts).toHaveLength(0);
  });

  it("leaves the notice out of what the model reads when real mail is there too", async () => {
    mocks.searchIds = ["msg1", "notice1"];
    mocks.claudeText = '{"paid": false, "amount": null, "method": null, "note": "Nothing conclusive"}';
    await callRoute();
    expect(mocks.claudeUserContent).toContain("I just sent the deposit");
    expect(mocks.claudeUserContent).not.toContain("Client reported payment");
    expect(mocks.claudeUserContent).not.toContain("soloxsnaps-unverified-payment-report");
  });

  it("excludes the notice from every search that is not limited to a payment provider's address", async () => {
    mocks.claudeText = '{"paid": false, "amount": null, "method": null, "note": "Nothing"}';
    await callRoute();
    // Searches limited to a provider's own sending domain cannot return the studio's notice.
    const open = mocks.searchQueries.filter((query) => !query.startsWith("from:("));
    expect(open.length).toBeGreaterThanOrEqual(3);
    for (const query of open) expect(query, query).toContain('-subject:"client reported payment" -"soloxsnaps-unverified-payment-report"');
  });

  it("returns 502 and writes nothing when the model output is unparseable", async () => {
    mocks.claudeText = "I'm sorry, I couldn't determine the payment status from these emails.";
    const res = await callRoute();
    const json = await res.json();

    expect(res.status).toBe(502);
    expect(json.code).toBe("PAYMENT_RESPONSE_PARSE_FAILED");
    expect(json.error).toBe("Payment analysis returned an invalid response.");
    expect(json.raw_preview.length).toBeLessThanOrEqual(200);
    // The failure must not be recorded as "unpaid" — no DB writes at all.
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.upserts).toHaveLength(0);
  });

  it("returns 502 and writes nothing when the Claude request fails", async () => {
    mocks.claudeError = new Error("api down");
    const res = await callRoute();
    const json = await res.json();

    expect(res.status).toBe(502);
    expect(json.code).toBe("PAYMENT_ANALYSIS_FAILED");
    expect(mocks.updates).toHaveLength(0);
  });

  it("marks the inquiry paid when Claude returns fenced JSON", async () => {
    mocks.claudeText =
      '```json\n{"paid": true, "amount": "$200", "method": "Venmo", "note": "Client confirmed the deposit"}\n```';
    const res = await callRoute();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.paid).toBe(true);
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.updates[0].table).toBe("inquiries");
    expect(mocks.updates[0].values.payment_status).toBe("paid");
    expect(mocks.updates[0].values.booking_confirmed).toBe(true);
    expect(String(mocks.updates[0].values.payment_note)).toContain("$200");
  });

  it("records a payment Sync All already detected without scanning Gmail or asking Claude", async () => {
    mocks.confirmed.push([{ stagingId: 3, inquiryId: 42, clientName: "Jane Doe", amountCents: 20000 }]);
    const res = await callRoute();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toMatchObject({ paid: true, amount: "$200", ledger: "recorded" });
    expect(mocks.autoConfirm[0].scope).toEqual({ inquiryId: 42 });
    expect(mocks.searchQueries).toHaveLength(0);
    expect(mocks.claudeUserContent).toBe("");
  });

  it("records a freshly detected payment in revenue with no review step", async () => {
    mocks.claudeText = '{"paid": true, "amount": "$200", "method": "Venmo", "note": "Venmo receipt from Jane"}';
    mocks.confirmed.push([], [{ stagingId: 9, inquiryId: 42, clientName: "Jane Doe", amountCents: 20000 }]);
    const json = await (await callRoute()).json();

    expect(json.ledger).toBe("recorded");
    expect(mocks.inserts.some(i => i.table === "payments_staging")).toBe(true);
  });

  it("searches the invoicing provider's payment-on-the-way notice for this client first", async () => {
    mocks.claudeText = '{"paid": false, "amount": null, "method": null, "note": "No payment evidence found"}';
    await callRoute();
    expect(mocks.searchQueries[0]).toBe('from:(no-reply@notifications.pixiesetmail.com OR notifications@pixiesetmail.com) subject:"Payment on the way" "Jane Doe"');
  });

  it("never overwrites an existing deposit date on a re-check", async () => {
    mocks.claudeText = '{"paid": true, "amount": "$200", "method": "Venmo", "note": "Venmo receipt"}';
    await callRoute();
    expect(mocks.updates[0].values).not.toHaveProperty("deposit_paid_at");
    expect(mocks.conditionalUpdates).toEqual([{ table: "inquiries", values: { deposit_paid_at: expect.any(String) } }]);
  });

  it("says a same-amount detection is waiting in review instead of calling it recorded", async () => {
    mocks.claudeText = '{"paid": true, "amount": "$200", "method": "Venmo", "note": "Venmo receipt"}';
    mocks.existingRows = { payments_staging: [{ id: 3 }] };
    expect((await (await callRoute()).json()).ledger).toBe("staged");
  });

  it("stages a paid result for revenue review so Paid never sits beside a $0 ledger", async () => {
    mocks.claudeText = '{"paid": true, "amount": "$200", "method": "Venmo", "note": "Client confirmed the deposit"}';
    const res = await callRoute();
    const json = await res.json();

    expect(json.ledger).toBe("staged");
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.inserts[0].table).toBe("payments_staging");
    expect(mocks.inserts[0].values).toMatchObject({
      inquiry_id: 42, amount_cents: 20000, method: "Venmo", status: "pending", source: "auto",
    });
  });

  it("does not stage a second copy when the payment is already recorded", async () => {
    mocks.claudeText = '{"paid": true, "amount": "$200", "method": "Venmo", "note": "Client confirmed the deposit"}';
    mocks.existingRows = { payments: [{ id: 7 }] };
    const json = await (await callRoute()).json();

    expect(json.ledger).toBe("already_recorded");
    expect(mocks.inserts).toHaveLength(0);
  });

  it("warns instead of staging when a paid result has no amount", async () => {
    mocks.claudeText = '{"paid": true, "amount": null, "method": "Venmo", "note": "Client said they paid"}';
    const json = await (await callRoute()).json();

    expect(json.paid).toBe(true);
    expect(json.ledger).toBe("no_amount");
    expect(json.warning).toContain("nothing was added to revenue");
    expect(mocks.inserts).toHaveLength(0);
  });

  it("searches client-attributed evidence before generic provider queries", async () => {
    mocks.claudeText = '{"paid": false, "amount": null, "method": null, "note": "No payment evidence found"}';
    await callRoute();

    // Name-scoped provider searches first, then the client thread — generic
    // provider searches (newest-first, mostly Chris's own purchases) must
    // never crowd these out of the MAX_EMAILS cap.
    expect(mocks.searchQueries[1]).toContain('"Jane Doe"');
    expect(mocks.searchQueries[1]).toContain("venmo.com");
    expect(mocks.searchQueries[2]).toContain('"Jane"');
    expect(mocks.searchQueries[3]).toContain("jane@example.com");
    const genericVenmoIdx = mocks.searchQueries.findIndex(q => q.startsWith("from:(venmo.com)"));
    expect(genericVenmoIdx).toBeGreaterThan(2);
  });

  it("includes From/Subject headers in the email context sent to Claude", async () => {
    mocks.claudeText = '{"paid": false, "amount": null, "method": null, "note": "No payment evidence found"}';
    await callRoute();

    expect(mocks.claudeUserContent).toContain("From: Jane Doe <jane@example.com>");
    expect(mocks.claudeUserContent).toContain("Subject: Deposit sent!");
    expect(mocks.claudeUserContent).toContain("I just sent the deposit via Venmo");
  });

  it("records an unpaid check as a note only, never as a payment", async () => {
    mocks.claudeText = '{"paid": false, "amount": null, "method": null, "note": "No payment evidence found"}';
    const res = await callRoute();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.paid).toBe(false);
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.updates[0].values.payment_status).toBeUndefined();
    expect(mocks.updates[0].values.payment_note).toBe("No payment evidence found");
    expect(mocks.inserts).toHaveLength(0);
    expect(json.ledger).toBeUndefined();
  });
});
