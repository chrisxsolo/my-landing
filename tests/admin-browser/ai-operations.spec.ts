import { expect, test } from "@playwright/test";
import { mockAdmin } from "./fixtures";
import { contrastFailures } from "./contrast";

const id = "00000000-0000-4000-8000-000000000001";
const now = "2027-06-03T12:00:00Z";
const row = {
  id, inquiry_id: 501, expected_revision: 1, state: "failed", reason: "exhausted", origin: "inbox",
  mode: "review", attempts: 4, created_at: now, started_at: now, finished_at: now, version: 1,
  timeline: [{ at:now, event:"failed", attempt:4 }], inbox_jobs: { state:"done", uncertain:false, cost:null },
  decision: { agreement:"proposed", fields:{ time:"missing", location:"explicit" } },
};
const status = {
  mode:"review", health:"Degraded", email:{month:"2027-06",mode:"live",sync:now,approved:true,model:"fixture",effort:"low",spend:0.51,budget:5},
  queue:{active:true,control:{paused:false,disabled:[],heartbeat:now,last_success:now},
    stats:{pending:1,review:2,failed:1,unknown:0,prepared:2,unchanged:0,recent:10,evaluated:7,recentFailed:1,replies:2,median:1.2,p95:3.9,
      labeled:1,correct:1,flagged:2,stale:0,extractCalls:0,extractHeld:0,extractSpend:0},
    count:1, pageSize:15,rows:[row]},
};
for (const width of [320,390,1280]) {
  test("review a failed run at " + width,async ({page,baseURL}, testInfo) => {
    expect(new URL(baseURL!).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);
    await mockAdmin(page);
    await page.setViewportSize({width,height:920});
    await page.emulateMedia({colorScheme:width===390 ? "dark":"light"});
    const actions:unknown[] = [];
    await page.route("**/api/admin/ai-operations*",route=>{
      const req = route.request();
      if (req.method()==="POST") actions.push(req.postDataJSON());
      const empty = new URL(req.url()).searchParams.get("state")==="stale";
      return route.fulfill({json:empty ? {...status,queue:{...status.queue,rows:[],count:0}} : status});
    });
    await page.goto("/admin?tab=ai");
    const panel = page.getByRole("region",{name:"AI Operations"});
    await expect(panel.getByText("Degraded",{exact:true})).toBeVisible({timeout:20000});
    await panel.locator("summary").filter({hasText:"Inquiry #501"}).press("Enter");
    await expect(panel.getByRole("link",{name:"Review booking"})).toHaveAttribute("href","/admin/booking-approvals?inquiry=501");
    expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    expect(await contrastFailures(panel)).toEqual([]);
    await panel.screenshot({path:testInfo.outputPath("operations.png")});
    await panel.getByRole("button",{name:"Retry evaluation"}).click();
    await expect.poll(()=>actions).toEqual([{action:"retry",id}]);
    await panel.getByLabel("Status",{exact:true}).selectOption("stale");
    await expect(panel.getByText(/No runs match/)).toBeVisible();
    await panel.getByRole("button",{name:"Writing & training"}).click();
    await expect(page.getByRole("heading",{name:"AI Training"})).toBeVisible();
  });
}
