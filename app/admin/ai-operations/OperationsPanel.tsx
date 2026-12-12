"use client";

import { useEffect, useState, type ComponentProps } from "react";
import type { Action, Operations, Run } from "@/lib/crmOrchestration/admin";
import { roles } from "@/lib/crmOrchestration/registry";
import { formatCents } from "@/lib/invoices/money";
import { T } from "../adminTheme";
import AiTab from "../AiTab";
import { AssistantPanel } from "../InboxAssistant";
import { href, path, theme } from "../booking-approvals/shared";
import s from "../booking-approvals/approval.module.css";

const API = "/api/admin/ai-operations";
const row = "flex flex-wrap items-center gap-x-4 gap-y-2";
const muted = "text-sm text-[var(--secondary)]";
const divider = "border-t border-[var(--line)] py-4";
const linkStyle = { color: "var(--ink)" };
const when = (value?: string | null) => value ? new Date(value).toLocaleString("en-US", {
  timeZone:"America/Los_Angeles", dateStyle:"medium", timeStyle:"short",
}) + " PT" : "No check recorded";
const label = (value:string) => value.replaceAll("_"," ");
const mode = { off:"Off", shadow:"Shadow comparison", review:"Review only", prepare:"Draft preparation" };
type Submit = (action: Action) => void;
type Queue = NonNullable<Operations["queue"]>;
type Controls = { queue: Queue; submit: Submit; busy:boolean };

function useOperations() {
  const [data,setData] = useState<Operations>();
  const [query,setQuery] = useState("");
  const [page,setPage] = useState(0);
  const [nonce,setNonce] = useState(0);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(true);
  const refresh = () => setNonce(n=>n+1);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      setBusy(true);
      setError("");
      try {
        const res = await fetch(API+"?page="+page+(query ? "&"+query : ""),{cache:"no-store",signal:controller.signal});
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!result?.email || !result?.health) throw Error();
        if (!controller.signal.aborted) setData(result);
      } catch {
        if (!controller.signal.aborted) { setError("Operations unavailable. Refresh to check the queue."); }
      } finally { if (!controller.signal.aborted) setBusy(false); }
    }
    void read();
    return () => controller.abort();
  },[query,page,nonce]);
  async function submit(action:Action) {
    setBusy(true);
    try {
      const res = await fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(action)});
      if (!res.ok || !(await res.json()).ok) throw Error();
      refresh();
    } catch {
      setError("Could not confirm this change. Refresh before trying again.");
      setBusy(false);
    }
  }
  return { data, busy, error, refresh, submit, page, setPage, filter:(q:string)=>{setPage(0);setQuery(q);} };
}

function Overview({data,submit,busy}: {data:Operations;submit:Submit;busy:boolean}) {
  const { queue, email, health } = data;
  const stats = queue?.stats;
  return <div className="space-y-3 py-4">
    <div className={row}>
      <strong className={health==="Degraded"?"text-[var(--warning)]":""}>{health}</strong>
      <span>{mode[data.mode]}</span>
      {queue?.active && <button disabled={busy} onClick={()=>submit({action:"pause",paused:!queue.control.paused})}>
        {queue.control.paused?"Resume workflow":"Pause workflow"}
      </button>}
    </div>
    {stats && <div className={row}>
      <span className="font-semibold">{stats.review} runs flagged for review</span>
      <span>{stats.pending} pending</span><span>{stats.failed} failed</span><span>{stats.unknown} uncertain Gmail writes</span>
    </div>}
    <div className={muted}>
      {queue && <p>Worker check · {when(queue.control.heartbeat)} · Last success · {when(queue.control.last_success)}</p>}
      {!!stats?.extractHeld && <p role="alert">Extraction usage is unresolved. Check provider records before resuming.</p>}
      <p>Inbox {email.mode} · {when(email.sync)} · Checks are overdue after 30 minutes.</p>
      <p>{email.spend == null ? "Usage unavailable" : "Estimated email usage and reservations · $"+email.spend.toFixed(2)+" of $"+email.budget.toFixed(2)+" · "+email.month+" PT"}</p>
    </div>
    {data.mode==="off" && <p>Booking automation is off. You can still use manual booking approvals and inbox controls.</p>}
    {health==="Not configured" && <p>Check the inbox connection and server settings before enabling automation.</p>}
    {health==="Not installed" && <p>Queue storage is unavailable. Check the CRM migration.</p>}
    {health==="Degraded" && <p>Check failed runs, worker timing and Gmail status before retrying.</p>}
  </div>;
}

function Results({stats}:{stats:NonNullable<Queue["stats"]>}) {
  const counts = (values:Record<string,number>) => Object.entries(values).map(([name,n])=>n+" "+label(name)).join(" · ");
  return <div className={muted+" space-y-1 mb-3"}>
    <p>{stats.prepared} prepared · {stats.flagged} flagged · {stats.stale} stale</p>
    {stats.decisions && <p>Agreement · {counts(stats.decisions)}</p>}
    {stats.reasons && <p>Review reasons · {counts(stats.reasons)}</p>}
    <p>{stats.labeled ? stats.correct+" of "+stats.labeled+" labeled candidates marked correct" : "No candidates labeled yet."}</p>
  </div>;
}

function Roles({queue,submit,busy,email}:Controls & {email:Operations["email"]}) {
  const { stats,control } = queue;
  return <details>
    <summary>Roles and limits</summary>
    <p className={muted}>Changing roles cancels queued and running evaluations. Inbox replies and independent follow-ups keep their own settings.</p>
    <p className="my-3">Last seven days · {stats ? stats.recent+" runs · "+stats.recentFailed+" failed · "+stats.unchanged+" unchanged" : "No data"}</p>
    {stats && <Results stats={stats}/>}
    {stats?.median != null && stats.p95 != null && <p className={muted}>Latest attempt duration · median {stats.median.toFixed(1)}s · 95th percentile {stats.p95.toFixed(1)}s</p>}
    {stats && <p className={muted}>Review-only extraction · {stats.extractCalls} calls or holds · {email.extractionDaily ? "$"+stats.extractSpend.toFixed(3)+" of $"+email.extractionDaily+" today (PT)" : "Off"}</p>}
    {roles.map(({id,action,version,depends,model})=>{
      const disabled = control.disabled.includes(id);
      const runs = !stats ? null : id==="email" ? stats.replies : id==="orchestrator" ? stats.recent : id==="booking" ? stats.evaluated : stats.prepared;
      return <div className={divider+" grid items-center gap-2 sm:grid-cols-[1fr_2fr_auto]"} key={id}>
        <div><strong className="capitalize">{id}</strong> v{version}<p className={muted}>{action}</p></div>
        <div className={muted}>{depends} · {runs ?? "—"} {model?"paid runs":id==="booking"||id==="orchestrator"?"runs":"prepared"}
          <p>{model ? email.model+" · "+email.effort+" effort · AI "+(email.approved?"approved":"paused") : id==="booking" && email.extractionDaily ? "Review only · "+email.model : "No model"}</p>
        </div>
        {id!=="email" && id!=="orchestrator" && <button disabled={busy || !queue.active || control.paused}
          onClick={()=>submit({action:"role",role:id,enabled:disabled})}>{disabled?"Enable":"Pause"} {id}</button>}
      </div>;
    })}
  </details>;
}

function Filters({filter}:{filter:(query:string)=>void}) {
  return <form className="grid grid-cols-2 gap-3 pb-4 md:grid-cols-3 xl:grid-cols-6" onChange={e=>{
    const form = e.currentTarget;
    if (!form.checkValidity()) return;
    const q = new URLSearchParams();
    new FormData(form).forEach((v,k)=>{ if(v) q.set(k,String(v)); });
    filter(q.toString());
  }} onSubmit={e=>e.preventDefault()}>
    <label>Status<select name="state" aria-label="Status"><option value="">All runs</option>
      {["queued","running","needs_review","failed","retry_wait","stale","succeeded","cancelled"].map(v=>
        <option value={v} key={v}>{label(v)}</option>)}
    </select></label>
    <label>Role<select name="role" aria-label="Role"><option value="">All roles</option>
    {roles.map(r=><option key={r.id} value={r.id}>{r.id}</option>)}
    </select></label>
    <label>Inquiry<input type="number" name="inquiry" min="1" placeholder="ID"/></label>
    <label>Trigger<select name="origin" aria-label="Trigger"><option value="">All</option><option value="inbox">Inbox</option><option value="shadow">Manual shadow</option></select></label>
    <label>From (PT)<input name="from" type="date"/></label>
    <label>To (PT)<input name="to" type="date"/></label>
  </form>;
}

function Artifacts({run}:{run:Run}) {
  const { booking:b, artifacts:a } = run;
  return <>
    <div className={row}>
      {run.inquiry_id && <a style={linkStyle} href={href(run.inquiry_id)}>Review booking</a>}
      {run.thread && <a style={linkStyle} href={run.thread} target="_blank" rel="noreferrer">Check thread in Gmail</a>}
      {b?.invoice && <a style={linkStyle} href={"/admin?tab=invoices&invoice="+b.invoice}>Invoice · {a?.invoice ?? "Check status"}</a>}
      {b?.contract && <a style={linkStyle} href={"/admin?tab=contracts&contract="+b.contract}>Contract · {a?.agreement ?? "Check status"}</a>}
      {b?.gallery && <a style={linkStyle} href={"/admin/galleries/"+b.gallery}>Gallery · {a?.gallery ?? "Check status"}</a>}
    </div>
    {b && <div>{(["extracted","saved"] as const).map(k=>{
      const f = b[k];
      return f && <p key={k}>{k==="saved"?"Saved":"Extracted"} · {f.date} {f.time} PT · {f.location} · {f.packageKey}</p>;
    })}</div>}
    {a && <p>Current booking · {a.state} · Recorded payments {formatCents(a.paid)}</p>}
    <p>Inbox · {run.inbox_jobs.uncertain ? "Check Gmail before taking action" : label(run.inbox_jobs.state)}</p>
  </>;
}

function RunDetail({run,queue,busy,submit}: Controls & {run:Run}) {
  const { decision:d } = run;
  const enabled = queue.active && !queue.control.paused && !queue.control.disabled.includes("booking") && !busy;
  const replay = run.origin==="inbox" && !run.inbox_jobs.uncertain && !["running","queued","retry_wait"].includes(run.state);
  return <details>
    <summary><span className="inline-grid w-full items-center gap-2 sm:grid-cols-[1fr_1.4fr_2fr]">
      <strong>Inquiry #{run.inquiry_id ?? "removed"}</strong><span>{label(run.state)}{run.reason && " · "+label(run.reason)}</span>
      <span className={muted}>{when(run.created_at)}</span>
    </span></summary>
    <div className="space-y-3 py-2">
      <p className={muted}>Run {run.id} · v{run.version} · {mode[run.mode]} · Revision {run.expected_revision} · {run.attempts} attempts</p>
      {d && <div><strong>Agreement · {d.agreement}</strong>
        <p>{Object.entries(d.fields).map(([field,status])=>field+" "+status).join(" · ")}</p>
        {d.offer && <p className={muted}>Offer {d.offer}{d.acceptance && " · Acceptance "+d.acceptance}</p>}
        <p className={muted}>{d.method==="model_assisted"?"Model suggestion for review":"Deterministic check"}</p>
        {d.differences && <p>{d.differences.length ? "Differs from saved details · "+d.differences.join(", ") : "Compared fields match saved details."}</p>}
      </div>}
      {run.model && <p className={muted}>Extraction · {run.model} · prompt v{run.prompt_version} · {run.usage && run.cost != null ?
        run.usage.input_tokens+" input and "+run.usage.output_tokens+" output tokens · "+run.usage.duration_ms+" ms · $"+run.cost.toFixed(4) : "Usage pending"}</p>}
      <Artifacts run={run}/>
      {run.booking?.extracted && run.origin==="inbox" && ["succeeded","needs_review"].includes(run.state) &&
        <div className={row}>
          <span>Extraction feedback only</span>
          {[true,false].map(correct=><button key={String(correct)} disabled={busy || !queue.active || run.correct===correct}
            aria-pressed={run.correct===correct} onClick={()=>submit({action:"label",id:run.id,correct})}>
            {correct?"Looks correct":"Needs correction"}
          </button>)}
        </div>}
      <ol className={muted}>{run.timeline.map((event,i)=><li key={i}>{when(event.at)} · {label(event.event)} {event.reason && "· "+label(event.reason)}</li>)}</ol>
      {replay && <div className={row}>
        {["failed","cancelled"].includes(run.state) && <button disabled={!enabled} onClick={()=>submit({action:"retry",id:run.id})}>Retry evaluation</button>}
        <button disabled={!enabled} onClick={()=>submit({action:"shadow",id:run.id})}>Run shadow check</button>
      </div>}
    </div>
  </details>;
}

export default function OperationsPanel({assistant}:{assistant?:ComponentProps<typeof AssistantPanel>["assistant"]}) {
  const [training,setTraining] = useState(false);
  const {data,error,refresh,busy,submit,filter,page,setPage} = useOperations();
  const q = data?.queue;
  return <>
    <section aria-label="AI Operations" style={theme} className={s.surface+" min-w-0 rounded-xl p-4 sm:p-6"}>
      <div className={row}>
        <h2 className="mr-auto text-xl font-semibold">AI Operations</h2>
        <a style={linkStyle} href={path}>Booking approvals</a>
        <button onClick={()=>setTraining(!training)}>{training?"Back to runs":"Writing & training"}</button>
        {!training && <button disabled={busy} onClick={refresh}>Refresh</button>}
      </div>
      <div hidden={training} aria-busy={busy}>
        {busy && <p role="status" className="py-3">Checking the queue…</p>}
        {error && <p role="alert" className="py-3">{error}</p>}
        {data && <Overview data={data} submit={submit} busy={busy || !!error}/>}
        {assistant && <div style={{background:T.panelSolid,colorScheme:"light"}} className="px-3"><AssistantPanel assistant={assistant}/></div>}
        {q && data && <Roles queue={q} email={data.email} submit={submit} busy={busy || !!error}/>}
        {q && <>
          <h3 className="mb-3 mt-6 text-lg font-semibold">Booking runs</h3>
          <Filters filter={filter}/>
          {!q.rows?.length && <p role="status">{q.stats?.recent || page ? "No runs match these filters." : "No evaluations yet. Verified inbox activity will appear here."}</p>}
          {q.rows?.map(run=><RunDetail key={run.id} run={run} queue={q} submit={submit} busy={busy || !!error}/>)}
          {(page>0 || (q.count??0)>q.pageSize) && <div className={row+" "+divider}>
            <button disabled={!page||busy} onClick={()=>setPage(page-1)}>Previous</button>
            Page {page+1} · {q.count} runs
            <button disabled={(page+1)*q.pageSize>=(q.count??0)||busy} onClick={()=>setPage(page+1)}>Next</button>
          </div>}
        </>}
      </div>
    </section>
    {training && <div className="pt-4"><AiTab/></div>}
  </>;
}
