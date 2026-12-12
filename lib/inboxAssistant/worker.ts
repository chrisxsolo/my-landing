import { randomUUID } from 'node:crypto'
import { connect,type Connection } from './connection'
import { GmailError,pull } from './history'
import { execute } from './process'
import { active,change,claim,db,delay,editors,iso,jobs } from './store'
import type { Account } from './types'

type Config={mailbox:string;topic:string}
const release={lease:null,lease_until:null}

async function sync(a:Account,c:Connection,topic:string) {
  if (!a.renewed_at || Date.parse(a.renewed_at)<Date.now()-86400000 ||
    !a.watch_expires || Date.parse(a.watch_expires)<Date.now()+86400000) {
    await active(a)
    const expires=await c.renew(topic)
    await change(a,{renewed_at:iso(),watch_expires:expires})
  }
  const progress=await pull(a,c.read,async(batch,recovery)=>{
    await active(a)
    const rows=batch.map(m=>({mailbox:a.mailbox,generation:a.generation,message_id:m.id,thread_id:m.threadId,recovery}))
    await db().from(jobs).upsert(rows,{onConflict:'mailbox,message_id',ignoreDuplicates:true}).throwOnError()
  })
  const complete=!progress.page && !progress.rebuild
  await change(a,{...progress,failures:0,retry_at:null,issue:null,
    ...(complete && {last_sync:iso()})})
  return complete
}

async function interrupted(a:Account,err:unknown) {
  const revoked=err instanceof GmailError && [401,403].includes(err.status)
  const stop=revoked || a.failures>=5
  const issue=revoked?'Reconnect Gmail and check Cloud permissions.':stop?
    'Sync paused after repeated failures. Restart preview.':'Sync interrupted. Retrying automatically.'
  await change(a,{...release,issue,failures:a.failures+1,retry_at:delay(a.failures),
    ...(stop && {mode:'off',generation:randomUUID(),preview_verified:null}),
    ...(err instanceof GmailError && err.status===400 && {page:null,rebuild:null})})
}

async function checkDrafts(a:Account,c:Connection) {
  const {data}=await db().from(jobs).select('id,draft_id,thread_id').eq('mailbox',a.mailbox)
    .eq('state','drafted').limit(100).throwOnError()
  if (!data.length) return
  const drafts=await c.drafts()
  const gone=data.filter(row=>drafts.get(row.draft_id)!==row.thread_id)
  if (!gone.length) return
  await active(a)
  await db().from(jobs).update({state:'stale',reason:'Draft no longer in Gmail. Check the thread.'})
    .in('id',gone.map(row=>row.id)).eq('state','drafted').throwOnError()
}

async function runOnce(config:Config,until:number) {
  const {data}=await db().rpc('inbox_claim',{p_mailbox:config.mailbox,p_lease:randomUUID()}).throwOnError()
  const a=data[0] as Account|undefined
  if (!a) return false
  try {
    if (a.mode==='live' && process.env.INBOX_LIVE_APPROVED!=='true') {
      await change(a,{...release,mode:'off',issue:'Live approval required.',generation:randomUUID()})
      return false
    }
    const c=await connect(a.mailbox,a.mode==='live')
    const complete=await sync(a,c,config.topic)
    await db().from(editors).delete().eq('mailbox',a.mailbox).lt('expires',iso()).throwOnError()
    for (let i=0;complete && i<10 && Date.now()<until;i++) {
      const job=await claim(a)
      if (!job) break
      await execute(a,c,job,until+4000)
    }
    if (a.mode==='live' && Date.now()<until) await checkDrafts(a,c)
    const result=await change(a,{...release,...(complete && a.mode==='preview' && {preview_verified:iso()})})
    return result.data.signal!==a.signal || !complete
  } catch (err) {
    await interrupted(a,err)
    return false
  }
}

export async function runWorker(config:Config) {
  const until=Date.now()+18000
  try {
    if (await runOnce(config,until) && Date.now()<until) await runOnce(config,until)
  } catch {
    // A failed release is safe. The next scheduled tick reclaims the lease.
    console.error('[inbox] mailbox lease lost or store unavailable')
  }
}
