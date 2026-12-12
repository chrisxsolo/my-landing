export const roles = [
  { id: "orchestrator", action: "Queue and validate", model: false, depends: "Inbox", version: 1 },
  { id: "booking", action: "Check agreement", model: false, depends: "Verified mail", version: 1 },
  { id: "invoice", action: "Price and schedule", model: false, depends: "Agreement", version: 1 },
  { id: "contract", action: "Check template", model: false, depends: "Invoice", version: 1 },
  { id: "gallery", action: "Private draft", model: false, depends: "Linked documents", version: 1 },
  { id: "email", action: "Draft replies", model: true, depends: "Inbox controls", version: 1 },
] as const;
