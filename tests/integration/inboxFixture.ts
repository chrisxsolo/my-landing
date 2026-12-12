import { randomUUID } from 'node:crypto'
import { service as db } from './helpers'

const mailbox='studio@example.org'
export async function inboxFixture(suffix='') {
  if (!suffix) {
    await db.from('gmail_credentials').insert({id:1,email:mailbox,access_token:randomUUID(),refresh_token:randomUUID()}).throwOnError()
    await db.from('inbox_accounts').insert({mailbox,mode:'live',cursor:'12345678',lease:randomUUID(),lease_until:new Date(Date.now()+90000).toISOString()}).throwOnError()
  }
  const {data:account}=await db.from('inbox_accounts').select('lease,generation').eq('mailbox',mailbox).single().throwOnError()
  const {data}=await db.from('inbox_jobs').insert({mailbox,generation:account.generation,state:'working',
    message_id:'def'+suffix,thread_id:'abc'+suffix,lease:account.lease}).select('id').single().throwOnError()
  return {jobId:data.id as string,lease:account.lease as string}
}
