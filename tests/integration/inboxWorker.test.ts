import { beforeAll,afterAll,it,expect,vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { service as db, resetDb } from './helpers'
import { inboxFixture } from './inboxFixture'
import * as operations from '@/lib/ai/emailOperations'
import { runWorker } from '@/lib/inboxAssistant/worker'

const mailbox='studio@example.org',client='alex@example.org'
const inbound=Date.parse('2027-06-03T22:00:00Z')
const metadata=(id:string,sent=false)=>({
  id,threadId:'abc',internalDate:String(inbound-(sent?5000:0)),labelIds:[sent?'SENT':'INBOX'],
  payload:{headers:[{name:'From',value:sent?mailbox:client},{name:'To',value:sent?client:mailbox},
    {name:'Authentication-Results',value:'mx.google.com; dmarc=pass header.from=example.org'},
    {name:'Subject',value:'Portrait session'},{name:'Message-ID',value:'<'+id+'@example.org>'}]},
})
const gmail=vi.hoisted(()=>({create:vi.fn(),thread:vi.fn(),body:vi.fn(),read:vi.fn(),renew:vi.fn()}))
const drafts=vi.hoisted(()=>new Map<string,string>())
const model=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/inboxAssistant/connection',()=>({connect:async()=>({...gmail,drafts:async()=>drafts,aliases:['studio@example.org'],
  signature:async()=>({html:'<b>Studio Signature</b>',text:'Studio Signature'})})}))
vi.mock('@/lib/ai/emailModel',async importOriginal=>({
  ...await importOriginal<typeof import('@/lib/ai/emailModel')>(),createEmailModelCaller:()=>model,
}))
beforeAll(async()=>{
  resetDb()
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL',process.env.SUPABASE_TEST_URL??'http://127.0.0.1:54321')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY',process.env.SUPABASE_TEST_SERVICE_KEY!)
  vi.stubEnv('ANTHROPIC_API_KEY',randomUUID())
  vi.stubEnv('INBOX_ASSISTANT_AI_APPROVED','true')
  vi.stubEnv('INBOX_LIVE_APPROVED','true')
  const {jobId}=await inboxFixture()
  await db.from('inbox_jobs').update({state:'pending',lease:null}).eq('id',jobId).throwOnError()
  await db.from('inbox_accounts').update({activated_at:'2027-06-01',lease:null,lease_until:null}).eq('mailbox',mailbox).throwOnError()
  await db.from('inquiries').insert({name:'Alex',email:client,created_at:'2027-05-01',message:'any afternoon',
    status:'responded',session_type:'Graduation',people:'1',gmail_thread_ids:['abc']}).throwOnError()
  gmail.renew.mockResolvedValue(new Date(Date.now()+86400000*7).toISOString())
  gmail.read.mockResolvedValue({historyId:'12345679',history:[{messagesAdded:[{message:{id:'def',threadId:'abc'}}]}]})
  gmail.thread.mockResolvedValue([metadata('aa',true),metadata('def')])
  gmail.body.mockImplementation(async id=>id==='aa'?'June 12, 2027, 4:00–4:30 PM Pacific at Garden Gate':'Yes, that works. Where should we park?')
  gmail.create.mockImplementation(async()=>{drafts.set('d1','abc');return {draftId:'d1',messageId:'bee'}})
  model.mockResolvedValue({text:"Hi Alex,\n\nI'll confirm parking details and get back to you!",model:'claude-sonnet-5-5',
    usage:{input_tokens:500,output_tokens:50,cache_creation_input_tokens:0,cache_read_input_tokens:0},durationMs:1,stopReason:'end_turn'})
})
afterAll(()=>vi.unstubAllEnvs())
it('processes unattended duplicate pushes through real CRM, validation and budget with a draft-only stub',async()=>{
  const spy=vi.spyOn(operations,"generateDraft")
  const run=()=>runWorker({mailbox,topic:'synthetic'})
  await Promise.all([run(),run()])
  await run()
  const {data:job}=await db.from('inbox_jobs').select('state,reason,attempts,draft_id').single().throwOnError()
  if(spy.mock.results.length) {
    const result=await spy.mock.results[0].value
    expect(result.validation.issues.map((i:{type:string})=>i.type).join(",")).toBe("")
    expect(result.validation.needsReview,JSON.stringify(result.context.warnings)).toBe(false)
  }
  expect(job.reason).toBeNull()
  expect(job).toMatchObject({state:'drafted',attempts:1,draft_id:'d1'})
  expect(gmail.renew).toHaveBeenCalledTimes(1)
  expect(gmail.create).toHaveBeenCalledTimes(1)
  expect(model).toHaveBeenCalledTimes(1)
  const [raw,id]=gmail.create.mock.calls[0]
  expect(id).toBe('abc')
  const mime=Buffer.from(raw,'base64url').toString()
  expect(mime).toContain('To: '+client)
  expect(mime).toContain('In-Reply-To: <def@example.org>')
  expect(mime.match(/Studio Signature/g)).toHaveLength(2) // once per MIME alternative
  const {data:row}=await db.from('inquiries').select('session_date,location,preferred_time,needs_reply,contract_sent_at').single()
  expect(row).toMatchObject({session_date:'2027-06-12',location:'Garden Gate',needs_reply:true,contract_sent_at:null})
  expect(row?.preferred_time).toMatch(/4:00.*4:30/)
})

it('never creates a second draft after an uncertain Gmail write, even on replay',async()=>{
  const run=()=>runWorker({mailbox,topic:'synthetic'})
  gmail.read.mockResolvedValue({historyId:'12345680',history:[{messagesAdded:[{message:{id:'cab',threadId:'abc'}}]}]})
  gmail.thread.mockResolvedValue([metadata('aa',true),{...metadata('cab'),internalDate:String(inbound+1000)}])
  drafts.clear()
  gmail.create.mockRejectedValueOnce(new Error('timeout'))
  await run()
  const job=await db.from('inbox_jobs').select('state,uncertain').eq('message_id','cab').single().throwOnError()
  expect(job.data).toMatchObject({state:'review',uncertain:true})
  await run()
  expect(gmail.create).toHaveBeenCalledTimes(2)
  expect(model).toHaveBeenCalledTimes(2)
})
it('keeps preview isolated and protects the cursor when a later page fails',async()=>{
  await db.from('inbox_accounts').update({mode:'preview'}).eq('mailbox',mailbox).throwOnError()
  const old=await db.from('inquiries').select('*').single().throwOnError()
  gmail.read.mockResolvedValueOnce({nextPageToken:'next',history:[{messagesAdded:[{message:{id:'dab',threadId:'abc'}}]}]})
    .mockRejectedValueOnce(new Error('interrupted'))
  const run=()=>runWorker({mailbox,topic:'synthetic'})
  await run()
  const state=await db.from('inbox_accounts').select('cursor,failures').single().throwOnError()
  expect(state.data).toEqual({cursor:'12345680',failures:1})
  await db.from('inbox_accounts').update({retry_at:null}).eq('mailbox',mailbox).throwOnError()
  gmail.thread.mockResolvedValue([metadata('aa',true),{...metadata('dab'),internalDate:String(inbound+2000)}])
  gmail.read.mockResolvedValue({historyId:'12345681',history:[{messagesAdded:[{message:{id:'dab',threadId:'abc'}}]}]})
  await run()
  expect((await db.from('inquiries').select('*').single().throwOnError()).data).toEqual(old.data)
  expect(gmail.create).toHaveBeenCalledTimes(2)
  expect(model).toHaveBeenCalledTimes(2)
})
