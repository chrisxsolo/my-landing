// Static companion to adminBoundaries.test.ts. Review guard changes in the diff.
import { readFileSync, readdirSync } from "node:fs";

const routes = readdirSync("app/api", { recursive: true })
  .filter(file => file.endsWith("/route.ts")).sort();

function boundary(route, source) {
  if (route === "admin/login") return "Login, session probe, logout";
  if (route === "admin/galleries/maintenance") return "Cron GET, admin POST";
  if (route.includes("/worker") || route === "inquiry-digest") return "Worker credential or authorized manual path";
  if (route.startsWith("galleries/")) return "Gallery access or gallery challenge";
  if (/^(contract|invoice|booking)\//.test(route)) return "Private document capability";
  if (route.startsWith("extension/")) return "Extension credential, CORS preflight";
  if (route === "crm/dot") return "Dedicated CRM credential";
  if (route === "calendar/sessions") return "Private calendar feed credential";
  if (route === "gmail/callback") return "Admin session and OAuth state";
  if (route.startsWith("auth/") || route === "client-sessions") return "Verified Supabase user";
  const guard = source.match(/\b(requireAdmin|adminInvoiceRoute|adminContractRoute|galleryRoute)\(/)?.[1];
  if (guard) return guard;
  if (/^(track-|links\/|contact$|availability$|testimonials$|client-document-recovery$)/.test(route)) return "Public input or public projection";
  return "Review separately";
}

let count = 0;
const entries = routes.map(file => {
  const route = file.replace("/route.ts", "");
  const source = readFileSync("app/api/" + file, "utf8");
  const methods = [...source.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS)\b/g)]
    .map(match => match[1] + " L" + source.slice(0,match.index).split("\n").length);
  count += methods.length;
  return "| `/api/" + route + "` | " + methods.join(", ") + " | " + boundary(route, source) + " |";
});
console.log("# API review inventory\n");
console.log(routes.length + " route files and " + count + " explicit handlers. Line numbers refer to the corresponding app/api route.ts file. Run `node scripts/route-inventory.mjs` to refresh.\n");
console.log("The last column is a review guide inferred at file level. See adminBoundaries.test.ts for actual credential rejection tests. A guard name here cannot establish object ownership or prove the behavior of every branch.\n");
console.log("| Path | Methods | Boundary |\n|---|---|---|");
console.log(entries.join("\n"));
