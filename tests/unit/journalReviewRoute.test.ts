import { it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/admin/journal-review/route";
it("keeps analytics and verification jobs private", async () => {
  for (const action of [GET, POST]) {
    const res = await action(new NextRequest("https://example.org/api/admin/journal-review?report=1"));
    expect(res.status).toBe(401);
  }
});
