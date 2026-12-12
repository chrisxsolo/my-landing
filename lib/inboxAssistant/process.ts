import { aiApproved } from './draftBudget'
import { prepareDraft } from './draft'
import { reconcile,candidates } from './evidence'
import { inspectThread } from './mail'
import { active,blocked,busy,db,delay,finish,jobs,manualLink,UNCERTAIN } from './store'
import { GmailError } from './history'
import type { Connection } from './connection'
import type { Account,Context,Job,Mail } from './types'

const CHANGED='Conversation changed. Review it in Gmail.'
class Changed extends Error {}
const review=(reason:string)=>({state:'review',reason})

async function inspect(c:Connection,j:Job) {
  const [meta,deny]=await Promise.all([c.thread(j.thread_id),blocked()])
  const fingerprint=JSON.stringify(meta.map(m=>[m.id,m.labelIds]))
  return {...inspectThread(meta,{id:j.message_id,threadId:j.thread_id},c.aliases,deny),fingerprint}
}

async function context(a:Account,c:Connection,j:Job,original:Mail[],fingerprint:string):Promise<Context> {
  if (a.mode==='off') throw new Changed()
  const relevant=original.filter(m=>!m.draft).slice(-10)
  const messages=await Promise.all(original.map(async m=>
    relevant.includes(m)?{...m,text:await c.body(m.id)}:m))
  return {
    mailbox:a.mailbox,mode:a.mode,jobId:j.id,lease:a.lease,messageId:j.message_id,
    threadId:j.thread_id,linkedId:await manualLink(j),messages,signature:c.signature,
    guard:async()=>{
      const current=await inspect(c,j)
      if (current.fingerprint!==fingerprint || JSON.stringify(current.messages)!==JSON.stringify(original)) throw new Changed()
      await active(a)
    },
  }
}

async function decide(a:Account,c:Connection,j:Job,ctx:Context,deadline:number) {
  const event=ctx.messages.find(m=>m.id===j.message_id)!
  const {inquiryId,canDraft,reason}=await reconcile(ctx)
  if (!inquiryId) {
    const choices=await candidates(event.sent?event.to:event.from,j.thread_id)
    return {...review(reason??CHANGED),candidates:choices.map(x=>x.id)}
  }
  const common={inquiry_id:inquiryId,candidates:[]}
  if (j.recovery) return {...common,...review('Recovered from a history gap. Check the latest message.')}
  if (reason) return {...common,...review(reason)}
  if (!canDraft) return {...common,state:a.mode==='preview'?'preview':'done',reason:'Reconciliation only'}
  if (ctx.messages.some(m=>m.draft) || await busy(j,inquiryId))
    return {...common,...review('Check existing drafts in Gmail or the CRM.')}
  if (Date.now()>deadline) throw new Error('Retry with a fresh invocation')
  const guard=async()=>{
    const drafts=await c.drafts()
    if ([...drafts.values()].includes(j.thread_id)) throw new Changed()
    await ctx.guard()
    if (await busy(j,inquiryId)) throw new Changed()
  }
  const result=await prepareDraft({...ctx,guard},inquiryId,async(raw,thread)=>{
    if (a.mode!=='live'||thread!==j.thread_id||!aiApproved()) throw new Changed()
    await db().rpc('inbox_begin_write',{p_job:j.id,p_lease:a.lease}).throwOnError()
    await active(a)
    return c.create(raw,thread)
  })
  if (result.draftId) return {...common,state:'drafted',draft_id:result.draftId,uncertain:false,reason:null}
  const state=a.mode==='preview'?'preview':result.reason==='No reply needed'?'done':'review'
  return {...common,state,reason:result.reason??null}
}

async function processMessage(a:Account,c:Connection,j:Job,deadline:number) {
  const {messages,reason,fingerprint}=await inspect(c,j)
  if (!messages) return reason?review(reason):{state:'skipped'}
  const event=messages.find(m=>m.id===j.message_id)!
  if (Date.parse(event.at)<Date.parse(a.activated_at)-60000) return {state:'skipped'}
  const other=event.sent?event.to:event.from
  if (!(await candidates(other,j.thread_id)).length)
    return review('No open inquiry. Review this conversation in Gmail.')
  if (a.mode==='live') {
    await db().from(jobs).update({state:'stale',reason:'New activity. Check the Gmail thread.'})
      .eq('mailbox',a.mailbox).eq('thread_id',j.thread_id).eq('state','drafted')
      .lt('updated_at',event.at).throwOnError()
  }
  return decide(a,c,j,await context(a,c,j,messages,fingerprint),deadline)
}

export async function execute(a:Account,c:Connection,j:Job,deadline:number) {
  try {
    await finish(a,j,await processMessage(a,c,j,deadline))
  } catch (error) {
    const {data}=await db().from(jobs).select('uncertain').eq('id',j.id).single().throwOnError()
    if (data.uncertain) return finish(a,j,review(UNCERTAIN))
    if (error instanceof Changed) return finish(a,j,review(CHANGED))
    if (error instanceof GmailError && error.status===404) return finish(a,j,review('Message unavailable in Gmail.'))
    const patch=j.attempts>=4 ? review('Retry limit reached. Check Gmail and the booking.')
      : {state:'pending',retry_at:delay(j.attempts),reason:'Temporarily unavailable. Retrying.'}
    await finish(a,j,patch)
    if (error instanceof GmailError) throw error
    console.error('[inbox] job interrupted')
  }
}
