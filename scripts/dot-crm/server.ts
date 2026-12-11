import { readFileSync, statSync } from "node:fs";
import { parse } from "dotenv";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createCrmServer } from "./tools";

async function main() {
  const path = process.env.DOT_CRM_CREDENTIAL_FILE;
  if (!path) throw new Error("Set DOT_CRM_CREDENTIAL_FILE to the private CRM credential file.");
  const stat = statSync(path);
  if ((stat.mode & 0o077) !== 0 || !stat.isFile()) throw new Error("CRM credential file must be private (chmod 600).");
  const token = parse(readFileSync(path)).DOT_CRM_TOKEN;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new Error("The CRM credential file is invalid.");
  await createCrmServer(token).connect(new StdioServerTransport());
}
main().catch(() => { console.error("SoloXSnaps CRM could not start. Check its private credential file and installation."); process.exitCode = 1; });
