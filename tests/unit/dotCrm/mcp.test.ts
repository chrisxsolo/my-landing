import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, it, vi } from "vitest";
import { createCrmServer } from "../../../scripts/dot-crm/tools";
import { booking } from "./fixtures";

it("negotiates MCP, exposes only five scoped tools, validates input and preserves retry IDs", async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ connected: true }));
  const server = createCrmServer("a".repeat(64), fetcher);
  const client = new Client({ name: "synthetic-test", version: "1.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(clientSide), server.connect(serverSide)]);
  try {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "soloxsnaps_connection_status", "soloxsnaps_get_booking", "soloxsnaps_get_draft_options", "soloxsnaps_prepare_booking_drafts", "soloxsnaps_search_bookings",
    ]);
    const requestId = "5010f5a5-0000-4000-8000-000000000002";
    await client.callTool({ name: "soloxsnaps_prepare_booking_drafts", arguments: { request_id: requestId, booking } });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://www.soloxsnaps.com/api/crm/dot");
    expect(init?.redirect).toBe("error");
    expect(JSON.parse(String(init?.body))).toMatchObject({ action: "prepare", request_id: requestId });
    const result = await client.callTool({ name: "soloxsnaps_prepare_booking_drafts", arguments: { request_id: requestId, booking: { ...booking, confirmed: false } } });
    expect(result.isError).toBe(true); expect(fetcher).toHaveBeenCalledTimes(1);
  } finally { await client.close(); await server.close(); }
});
