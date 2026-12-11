export const CRM_ENDPOINT = "https://www.soloxsnaps.com/api/crm/dot";
export async function callCrm(token: string, payload: unknown, request: typeof fetch = fetch) {
  const response = await request(CRM_ENDPOINT, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(55_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  const parsed: unknown = await response.json().catch(() => null);
  const valid = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);
  const data = valid ? parsed as Record<string, unknown> : {
    error: "The CRM returned an unreadable response. Check the booking; retry draft preparation with the same request ID to avoid duplicates.",
  };
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data, isError: !response.ok || !valid };
}
