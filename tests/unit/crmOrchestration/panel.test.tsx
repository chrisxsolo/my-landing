// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, it, vi, expect } from "vitest";
import OperationsPanel from "@/app/admin/ai-operations/OperationsPanel";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const run = { id:crypto.randomUUID(), inquiry_id:501, state:"failed", attempts:4, version:1, created_at:"2027-06-01T10:00:00Z",
  mode:"review", origin:"inbox", timeline:[], reason:"exhausted", inbox_jobs:{state:"done",uncertain:false} };
const summary = { mode:"review", health:"Degraded",email:{mode:"live",spend:null},
  queue:{ active:true,control:{paused:false,disabled:[]},rows:[run],count:1,pageSize:15 } };
it("shows unknown usage, native review and scoped recovery without any send controls",async () => {
  const sent:unknown[] = [];
  vi.stubGlobal("fetch", async (_url:string, options?:RequestInit) => {
    if (options?.body) sent.push(JSON.parse(String(options.body)));
    return Response.json(summary);
  });
  render(<OperationsPanel />);
  expect(await screen.findByText("Degraded")).toBeTruthy();
  fireEvent.click(screen.getByText("Inquiry #501"));
  expect(screen.getByRole("link",{name:"Review booking"}).getAttribute("href")).toBe("/admin/booking-approvals?inquiry=501");
  fireEvent.click(screen.getByRole("button",{name:"Retry evaluation"}));
  expect(sent).toEqual([{action:"retry",id:run.id}]);
  expect(await screen.findByText(/Usage unavailable/)).toBeTruthy();
  expect(screen.queryByRole("button",{name:/send/i})).toBeNull();
});
it("renders errors without raw server data or a false healthy status", async () => {
  vi.stubGlobal("fetch",async()=>new Response("private error",{status:503}));
  render(<OperationsPanel/>);
  expect((await screen.findByRole("alert")).textContent).not.toContain("private");
  expect(screen.queryByText("Healthy")).toBeNull();
});
it("labels a matching candidate without approving or changing it", async()=>{
  const sent: unknown[] = [];
  const candidate = { date:"2028-03-30",time:"13:45",location:"Campus",packageKey:"graduation:standard" };
  const example = { ...run, state:"needs_review", booking:{extracted:candidate,saved:null,revision:1}, decision:{fields:{},agreement:"review"} };
  vi.stubGlobal("fetch", async (_url:string, options?:RequestInit)=>{
    if (options?.body) sent.push(JSON.parse(String(options.body)));
    return Response.json({...summary,queue:{...summary.queue,rows:[example]}});
  });
  render(<OperationsPanel/>);
  fireEvent.click(await screen.findByText("Inquiry #501"));
  fireEvent.click(screen.getByRole("button",{name:"Needs correction"}));
  expect(sent).toEqual([{ action:"label",id:run.id,correct:false }]);
});
