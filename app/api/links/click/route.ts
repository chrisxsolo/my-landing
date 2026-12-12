import { recordLink } from "@/lib/analytics/recordLink";

export function POST(request: Request) {
  return recordLink(request, "link_clicks");
}
