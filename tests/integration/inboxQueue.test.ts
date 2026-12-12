import { beforeAll, it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { service as db, anon, resetDb } from './helpers'
import { inboxFixture } from './inboxFixture'

beforeAll(()=>resetDb())
it('serializes a mailbox, deduplicates replay and fences old workers on disconnect',async()=>{
  const {jobId,lease}=await inboxFixture()
  const mailbox='studio@example.org'
  const guard=()=>db.rpc('inbox_assert_live',{p_job:jobId,p_lease:lease})
  expect((await guard()).error).toBeNull()
  expect((await anon.from('inbox_accounts').select('mailbox')).error).toBeTruthy()
  expect((await anon.rpc('inbox_assert_live',{p_job:jobId,p_lease:lease})).error).toBeTruthy()
  const {data:row}=await db.from('inbox_jobs').select('message_id,thread_id,generation,mailbox').single().throwOnError()
  expect((await db.from('inbox_jobs').insert(row)).error?.code).toBe('23505')
  await db.from('inbox_accounts').update({mode:'preview'}).eq('mailbox',mailbox).throwOnError()
  expect((await guard()).error).toBeTruthy()
  await db.from('inbox_accounts').update({mode:'live',lease_until:new Date(0).toISOString()}).eq('mailbox',mailbox).throwOnError()
  const claims=await Promise.all([1,2].map(()=>db.rpc('inbox_claim',{p_mailbox:mailbox,p_lease:randomUUID()}).throwOnError()))
  expect(claims.filter(c=>c.data?.length)).toHaveLength(1)
  expect((await guard()).error).toBeTruthy()
  await db.from('gmail_credentials').delete().eq('id',1).throwOnError()
  expect((await db.from('inbox_accounts').select('mode').single()).data?.mode).toBe('off')
})
