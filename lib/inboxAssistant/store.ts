import { createSupabaseServerClient } from '@/lib/supabaseServer'
import type { Account, Job } from './types'

export const accounts='inbox_accounts', jobs='inbox_jobs', editors='inbox_editors'
export const db=createSupabaseServerClient
export const iso=(ms=0)=>new Date(Date.now()+ms).toISOString()
export const delay=(n:number)=>iso(Math.min(3600,30*2**n)*1000)
export const UNCERTAIN='Check Gmail drafts before taking further action. Creation could not be confirmed.'

export function active(a:Account) {
  return db().from(accounts).select('mailbox').eq('mailbox',a.mailbox).eq('generation',a.generation)
    .eq('mode',a.mode).eq('lease',a.lease).gt('lease_until',iso()).single().throwOnError()
}
export function change(a:Account, patch:Record<string,unknown>) {
  return db().from(accounts).update(patch).eq('mailbox',a.mailbox).eq('generation',a.generation)
    .eq('mode',a.mode).eq('lease',a.lease).gt('lease_until',iso()).select('signal').single().throwOnError()
}

export async function claim(a:Account) {
  await active(a)
  const table=()=>db().from(jobs)
  // Recover a lost invocation. Once a Gmail write began, retry is unsafe.
  await table().update({state:'review',reason:UNCERTAIN}).eq('mailbox',a.mailbox)
    .eq('state','writing').neq('lease',a.lease).throwOnError()
  await table().update({state:'review',reason:'Retry limit reached.'}).eq('generation',a.generation)
    .eq('state','working').gte('attempts',4).throwOnError()
  await table().update({state:'pending'}).eq('generation',a.generation)
    .eq('state','working').neq('lease',a.lease).throwOnError()
  const {data:next}=await table().select('*').eq('generation',a.generation).eq('state','pending')
    .lte('retry_at',iso()).order('created_at').limit(1).maybeSingle<Job>().throwOnError()
  if (!next) return null
  const {data}=await table().update({state:'working',lease:a.lease,attempts:next.attempts+1})
    .eq('id',next.id).eq('state','pending').select('*').single<Job>().throwOnError()
  return data
}

export async function manualLink(j:Job) {
  if (j.manual) return j.inquiry_id
  const {data}=await db().from(jobs).select('inquiry_id').eq('mailbox',j.mailbox)
    .eq('thread_id',j.thread_id).eq('manual',true).eq('generation',j.generation)
    .order('updated_at',{ascending:false}).limit(1).maybeSingle().throwOnError()
  return data?.inquiry_id??null
}

export async function busy(j:Job,id:number) {
  const {data}=await db().from(editors).select('target').eq('mailbox',j.mailbox)
    .in('target',['t:'+j.thread_id,'i:'+id]).gt('expires',iso()).throwOnError()
  const {data:held}=await db().from(jobs).select('id').eq('mailbox',j.mailbox)
    .eq('thread_id',j.thread_id).eq('uncertain',true).limit(1).throwOnError()
  return !!(data.length || held.length)
}

export async function finish(a:Account,j:Job,patch:Record<string,unknown>) {
  await db().from(jobs).update(patch).eq('id',j.id).eq('lease',a.lease)
    .in('state',['working','writing']).select('id').single().throwOnError()
}

export async function blocked() {
  const {data}=await db().from('site_settings').select('value').eq('key','gmail_blocked_senders').maybeSingle().throwOnError()
  const values=data?JSON.parse(data.value):[]
  if (!Array.isArray(values)) throw new Error('Cannot verify blocked senders')
  return values.map((v:string)=>v.trim().toLowerCase())
}
