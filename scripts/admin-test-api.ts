// Server-rendered public pages in the admin interaction suite need a configured
// multi-group header and two journal posts. Never proxy requests to a database.
import { createServer } from "node:http";
import { DEFAULT_NAV_CONFIG, NAV_CONFIG_SETTING_KEY } from "../lib/navConfig";

const settings = [{ key: NAV_CONFIG_SETTING_KEY, value: JSON.stringify(DEFAULT_NAV_CONFIG) }];
const availability = ["available", "hold"].map((status, index) => ({
  date: new Date(Date.now() + (index + 1) * 86400000).toISOString().slice(0,10), status, note: null,
}));
const posts = [2, 1].map(id => ({
  id, slug: "fixture-" + id, title: "Synthetic post " + id, category: "professional",
  sites: ["professional"], published_at: "2026-01-0" + id + "T12:00:00Z",
  is_unpublished: false, content: "", excerpt: "Fixture", tags: [], images: [],
}));

createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url ?? "/", "http://localhost");
  const first = !Number(searchParams.get("offset"));
  const rows = pathname === "/rest/v1/site_settings" ? settings
    : pathname === "/rest/v1/availability" ? availability
    : pathname === "/rest/v1/blog_posts" ? posts : [];
  response.writeHead(request.method === "GET" ? 200 : 403, { "Content-Type": "application/json" });
  response.end(JSON.stringify(first && request.method === "GET" ? rows : []));
}).listen(55320, "127.0.0.1");
