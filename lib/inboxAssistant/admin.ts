import { randomUUID } from 'node:crypto'
import { gmailThreadUrl } from '@/lib/inquiryFollowUp/gmailClient'
import { configuration } from './auth'
import { connect } from './connection'
import { budgetStatus } from './draft'
import { aiApproved } from './draftBudget'
import { accounts,db,editors,iso,jobs } from './store'
import type { Account,Job } from './types'

type Current=Account & {preview_verified:string|null}
type Limits=Awaited<ReturnType<typeof budgetStatus>>

export async function current() {
  const {data}=await db().from('gmail_credentials').select('email').eq('id',1).maybeSingle().throwOnError()
  const mailbox=data?.email?.toLowerCase() as string|undefined
  if (!mailbox) return {}
  const result=await db().from(accounts).select('*').eq('mailbox',mailbox).maybeSingle<Current>().throwOnError()
  return {mailbox,a:result.data}
}

function allowLive(a:Current|null|undefined,limits:Limits) {
  return !!(a && a.mode==='preview' && !a.issue && !a.lease && a.preview_verified && Date.parse(a.preview_verified)>Date.now()-1800000 && a.watch_expires
    && Date.parse(a.watch_expires)>Date.now() && limits.spend!==null && limits.spend<limits.budget
    && process.env.INBOX_LIVE_APPROVED==='true' && aiApproved())
}

function health(mailbox:string|undefined,configured:boolean,a?:Current|null) {
  if (!mailbox) return 'Connect Gmail first.'
  if (!configured) return 'Cloud setup or mailbox verification required.'
  if (a?.issue) return a.issue
  if (!a || a.mode==='off') return 'Paused'
  if (!a.watch_expires) return 'Starting Gmail watch'
  if (Date.parse(a.watch_expires)<=Date.now()) return 'Gmail watch expired. Check worker health.'
  if (!a.last_sync || Date.parse(a.last_sync)<Date.now()-1800000) return 'Sync overdue or catching up.'
  return a.mode==='live' && !aiApproved()?'Watching Gmail. Automatic AI paused.':'Watching Gmail'
}

function retryable(a:Account,j:Job) {
  return a.mode!=='off' && a.generation===j.generation && j.state==='review'
    && j.cost==null && !j.uncertain && !j.draft_id && !j.recovery
}

async function recent(a:Account,inquiry?:number) {
  const queryFor=(states:string[],limit:number)=>{
  let query=db().from(jobs).select('id,thread_id,inquiry_id,state,reason,cost,draft_id,candidates,uncertain,generation,recovery')
    .eq('mailbox',a.mailbox).in('state',states)
    .order('updated_at',{ascending:false}).limit(limit)
  if (inquiry) query=query.eq('inquiry_id',inquiry)
  return query.returns<Job[]>().throwOnError()
  }
  const groups=await Promise.all([queryFor(['drafted'],100),queryFor(['review'],100),queryFor(['preview','done','stale'],10)])
  const data=groups.flatMap(group=>group.data)
  const ids=[...new Set(data.flatMap(j=>retryable(a,j)?j.candidates:[]))].slice(0,100)
  const choices=ids.length ? (await db().from('inquiries').select('id,name,session_type,session_date')
    .in('id',ids).throwOnError()).data : []
  return data.map(j=>{
    const threadUrl=gmailThreadUrl(a.mailbox,j.thread_id)
    const candidates=retryable(a,j)?choices.filter(r=>j.candidates.includes(r.id)).map(r=>({
      id:r.id,name:[r.name,r.session_type,r.session_date].filter(Boolean).join(' · '),
    })):[]
    return {id:j.id,threadId:j.thread_id,inquiryId:j.inquiry_id,state:j.state,reason:j.reason,
      canRetry:retryable(a,j) && !candidates.length,candidates,threadUrl,draftUrl:j.state==='drafted'?threadUrl:null}
  })
}

export async function status(inquiry?:number) {
  const [{mailbox,a},limits]=await Promise.all([current(),budgetStatus()])
  const ready=!!mailbox && configuration()?.mailbox===mailbox
  const pending=a && a.mode!=='off' ? (await db().from(jobs).select('id',{head:true,count:'exact'})
    .eq('generation',a.generation).in('state',['pending','working','writing']).throwOnError()).count : 0
  return {mode:a?.mode??'off',canPreview:ready,canLive:ready && pending===0 && allowLive(a,limits),
    health:health(mailbox,ready,a),lastSync:a?.last_sync??null,watchExpires:a?.watch_expires??null,
    pending:pending??0,...limits,items:a?await recent(a,inquiry):[]}
}

export async function pause() {
  await db().from(accounts).update({mode:'off',generation:randomUUID(),lease:null,lease_until:null,
    preview_verified:null,issue:null}).neq('mode','off').throwOnError()
}

export async function activate(mailbox:string,mode:'preview'|'live') {
  const {mailbox:connected,a}=await current()
  if (mailbox!==connected || a?.mode===mode || (mode==='live' && !allowLive(a,await budgetStatus()))) return false
  if (mode==='live' && a) {
    const {count}=await db().from(jobs).select('id',{head:true,count:'exact'}).eq('generation',a.generation)
      .in('state',['pending','working','writing']).throwOnError()
    if (count!==0) return false
  }
  const activated_at=iso()
  // Profile before watch covers even a notification racing the watch response.
  const c=await connect(mailbox,mode==='live')
  const patch={mode,cursor:c.baseline,activated_at,generation:randomUUID(),page:null,rebuild:null,
    lease:null,lease_until:null,issue:null,retry_at:null,failures:0,preview_verified:null,
    renewed_at:null,last_sync:null,watch_expires:null,
    ...(a?.issue && mode==='preview' && {activated_at:a.activated_at,last_sync:a.last_sync,rebuild:c.baseline})}
  if (a) {
    await db().from(accounts).update(patch).eq('mailbox',mailbox).eq('generation',a.generation)
      .select('mailbox').single().throwOnError()
  } else await db().from(accounts).insert({mailbox,...patch}).throwOnError()
  return true
}

export async function retry(mailbox:string,id:string,inquiryId?:number) {
  const {a}=await current()
  if (!a || a.mailbox!==mailbox) return false
  const {data:j}=await db().from(jobs).select('*').eq('mailbox',mailbox).eq('id',id).maybeSingle<Job>().throwOnError()
  if (!j || !retryable(a,j) || (inquiryId && !j.candidates.includes(inquiryId))) return false
  const patch=inquiryId ? {manual:true,inquiry_id:inquiryId,candidates:[]} : {}
  await db().from(jobs).update({...patch,state:'pending',reason:null,attempts:0,retry_at:iso()})
    .eq('id',id).eq('state','review').eq('uncertain',false).select('id').single().throwOnError()
  return true
}

export async function edit(mailbox:string,editor:string,target:string,editing:boolean) {
  if (editing) {
    await db().from(editors).upsert({mailbox,editor,target,expires:iso(12*3600000)}).throwOnError()
  } else {
    await db().from(editors).delete().eq('mailbox',mailbox).eq('target',target).eq('editor',editor).throwOnError()
  }
}
