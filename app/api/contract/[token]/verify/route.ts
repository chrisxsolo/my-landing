// Retired: signing now uses the private contract link, with no email challenge.
import { NextRequest } from "next/server";
import { contractLinkRoute, privateJson } from "@/lib/contracts/publicRoute";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return contractLinkRoute(req, token, "verify", async () => privateJson({ error: "Email codes are no longer needed. Reload the contract to sign directly." }, 410));
}
