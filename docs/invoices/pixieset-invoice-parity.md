# Pixieset invoice workflow: what was observed and what the CRM does

Inspected 2026-12-09 in Pixieset Studio Manager, signed in by the owner, read-only
except for one synthetic practice contact, one draft invoice and one draft contract
addressed to the owner. Nothing was sent, charged or changed in account settings.
No client data, private links or payment details are recorded here.

## Evidence matrix

| Pixieset screen / action | Observed behaviour | CRM equivalent | Gap | What was done | Verified by |
|---|---|---|---|---|---|
| Invoices list | Status tabs, summary cards, one row per invoice with status and amount | Invoices tab: metric cards, filter chips, search, sort | None that matters | Added a **Practice** filter; practice rows appear only there | `tests/unit/practice/practice.test.ts` (filters, counts) |
| New invoice | Pick a contact, lands in a draft editor | New invoice dialog (blank or from a booking) | No safe way to rehearse | **Practice invoice** button beside New invoice | `tests/integration/practice.test.ts` (start, reuse) |
| Editor order | Bill to → Items → Subtotal / discount / tax / Total → Notes → Due date → Payment schedule → Advanced | Client → Session → Items + totals → Payment schedule → Details | Due date came after the schedule | Reordered: Details (dates, notes) now sits above Payment schedule | Browser check |
| Due date picker | Calendar plus "On receipt / Within 7 / 14 / 21 / 30 / 90 days" | Plain date input | No shortcuts | Calendar icon opens **In 3 / 4 / 6 / 7 / 14 days, Choose a date…, custom days, Clear**; the resolved date is shown beside each | `deadlinePresets.test.ts`, `deadlineField.test.tsx` |
| Payment schedule | Toggle; each payment has amount ↔ percent linked and its own date picker | Rows with label, type, amount, date | No percent; no date shortcuts | Percent-of-total input per payment (typing a share sets the amount in whole cents); the deadline picker on every payment's due date | `editorState.test.ts` (percent), picker tests |
| Two payments | Schedule rows are edited independently | Retainer + balance rows | — | Kept as two separately editable deadlines; no second retainer, no third payment, no policy change | `practice.test.ts` ($50 + $50, different dates) |
| Send screen | Live preview of the email, editable subject and message, "Send me a copy" | Review & send dialog with preview, editable subject and message | "Send me a copy" | Not added: every invoice email leaves from the owner's Gmail, so a copy is already in Sent | — |
| Invoice menu | Duplicate, delete, void | More: recalculate, replace link, void, delete | No duplicate | **Duplicate as a new draft** (issue date today, past deadlines cleared, no payments carried, practice stays practice) | `practice.test.ts` (copy) |
| Client page | Invoice, amount due, pay actions | `/invoice/<token>` with Zelle / Venmo instructions and payment report | — | Practice invoices show a banner and placeholder instructions: no link, QR code or report form | `practice.test.ts`, browser check |
| Contract → Document expiry | "7 / 14 / 21 / 30 / 60 / 90 days after" | Sign by date input | No shortcuts | Same deadline picker on **Sign by** | `deadlineField.test.tsx`, browser check |

## Deliberately not copied

- Pixieset's proprietary branding and payment integrations. The editor now follows the owner's December 10 reference layout using the CRM's own components.
- "On receipt" and the 21 / 30 / 60 / 90-day shortcuts: the owner asked for 3, 4, 6, 7 and 14 days.
- Card payments. The CRM takes Zelle and Venmo and records payments by hand.

## Not observed (so not reproduced from evidence)

Sending an invoice and its confirmation, scheduled sends, "Send via link", Edit Design,
the result of Duplicate, invoice templates, reminder configuration, the client's payment
flow and the status after payment, and the contract signing flow. Each needs a real send
or a real payment, which this inspection did not do.

## Left in Pixieset

One contact ("Practice Client TEST", the owner's own address), draft invoice #1427
("PRACTICE session (test only)", $100) and one blank draft contract. None was sent.
They can be deleted from Pixieset at any time.

## December 10 editor update

The invoice editor follows the supplied screenshots: Bill to, full-width item rows,
subtotal/discount/tax/total, Notes, Final Payment Due, Payment Schedule, and Advanced
options. Client and session details remain editable; payment history is below the form.

New priced invoices default to a 50% retainer and remaining balance. The studio's
`invoice_settings.retainer_due_days` is configured to 7 for new booking invoices;
the blank-invoice editor and resolver fallback also use seven calendar days.
The final payment follows the confirmed session date. Sessions within seven days
cap the initial deadline at the session date. Unknown session dates remain empty.
Stored invoices are not rewritten by this change.

Changing the first amount adjusts the balance. The schedule can be switched to a
single payment, changed to equal installments, or extended and reduced. Editing the
final deadline updates the final installment, and changing a session date preserves
a separately chosen final deadline. Creation continues to use the booking resolver
for inquiry and linked email facts, and now also copies the inquiry phone number.

Payment methods and reminder drafts continue to use studio Payment settings. This
change does not add automatic email reminders, tipping, or additional currencies.
Verification: invoice unit and component tests, desktop/phone browser interaction,
TypeScript and ESLint checks. No client email or real payment is needed to test it.
