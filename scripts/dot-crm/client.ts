export const CRM_ENDPOINT = "https://www.soloxsnaps.com/api/crm/dot";
export async function callCrm(token: string, payload: unknown, request: typeof fetch = fetch) {
  const response = await request(CRM_ENDPOINT, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(55_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({ error: "The CRM returned an unreadable response. Check the booking before retrying." }));
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data, isError: !response.ok };
}
