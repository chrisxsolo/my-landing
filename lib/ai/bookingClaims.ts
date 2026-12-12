import type { AdminStatus } from "./adminStatus";
import type { ValidationIssue } from "./validateEmailDraft";

function unsupportedDelivery(text: string, admin: AdminStatus) {
  const claims = text.matchAll(/\bsent (?:you |over |out )?(?:the |your )?(invoice|contract)(?: and (?:the |your )?(invoice|contract))?\b|\b(invoice|contract) (?:is|has been) (?:sent|attached|on its way)\b/gi);
  for (const match of claims) {
    const papers = match.slice(1).map(word => word?.toLowerCase());
    if (papers.includes("invoice") && !admin.invoiceSent) return true;
    if (papers.includes("contract") && !admin.contractSent) return true;
  }
  return false;
}

// A message can prompt review, but cannot verify payment. This context has
// no outstanding-balance field, even when a retainer has been recorded.
function unsupportedPayment(draft: string, admin: AdminStatus) {
  const statements = draft.split(/[.!?\n]/).map(line =>
    line.replace(/\b(?:if|when|once|after|until)\b[^,]*?(?:,|$)/gi, "")
  ).join("\n");
  const receipt = /\b(?:deposit|retainer|payment) (?:was |is |has been )?(?:received|came through|went through|confirmed)\b/i
    .test(statements) || /\b(?:received|got) (?:your|the) (?:deposit|retainer|payment)\b/i.test(statements);
  const confirmed = /\b(?:your (?:session|date|booking) is|you(?:'re| are)) (?:officially )?(?:confirmed|booked|secured|locked in)\b/i.test(statements);
  const settled = /\b(?:paid in full|fully paid|no (?:remaining |outstanding )?balance)\b/i.test(statements);
  return settled || (receipt && !admin.depositPaid) || (confirmed && !admin.fullyBooked);
}

export function bookingClaimIssues(draft: string, admin: AdminStatus) {
  const issues: ValidationIssue[] = [];
  if (unsupportedDelivery(draft, admin)) {
    issues.push({
      type: "fabricated_booking_state", category: "factual", severity: "high",
      description: "Check delivery of each document mentioned in this draft.",
    });
  }
  if (unsupportedPayment(draft, admin)) {
    issues.push({
      type: "fabricated_payment", category: "factual", severity: "high",
      description: "Verify the payment, remaining balance and booking status before confirming them.",
    });
  }
  return issues;
}
