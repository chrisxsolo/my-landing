import { expect, it, vi } from 'vitest'
import { generateKeyPairSync, sign } from 'node:crypto'
import { verifyPush, notification } from '@/lib/inboxAssistant/auth'
import { pull, GmailError } from '@/lib/inboxAssistant/history'
import { inspectThread } from '@/lib/inboxAssistant/mail'

const mailbox='studio@example.org', subscription='projects/demo/subscriptions/mail'
const config={mailbox,subscription,audience:'https://example.org/push',service:'worker@example.org'}
const credentials=generateKeyPairSync('rsa',{modulusLength:2048})
const key={...credentials.publicKey.export({format:'jwk'}),kid:'one',alg:'RS256'}
const encoded=(obj:unknown)=>Buffer.from(JSON.stringify(obj)).toString('base64url')
const jwt=(overrides={})=>{
  const parts=encoded({kid:'one',alg:'RS256'})+'.'+encoded({iss:'https://accounts.google.com',email:config.service,
    aud:config.audience,email_verified:true,exp:Math.floor(Date.now()/1000)+120,...overrides})
  return 'Bearer '+parts+'.'+sign('RSA-SHA256',Buffer.from(parts),credentials.privateKey).toString('base64url')
}
it('binds Google signatures to verified principal, audience, issuer and expiry',async()=>{
  const keys=async()=>[key]
  expect(await verifyPush(jwt(),config,keys)).toBe(true)
  for(const token of [jwt()+'x',jwt({email_verified:false}),jwt({email:'foreign'}),jwt({aud:'other'}),jwt({iss:'other'}),jwt({exp:1})])
    expect(await verifyPush(token,config,keys)).toBe(false)
})
it('validates subscription, decimal string and mailbox',()=>{
  const event={subscription,message:{data:encoded({emailAddress:mailbox,historyId:'9007199254740993'})}}
  expect(notification(event,config)).toBe(true)
  expect(notification(event,{...config,mailbox:'other'})).toBe(false)
  expect(notification({...event,subscription:'wrong'},config)).toBe(false)
  expect(notification({...event,message:{data:'bad'}},config)).toBe(false)
})
const account={cursor:'9007199254740993',last_sync:null,activated_at:'2026-12-11T00:00:00Z',page:null,rebuild:null}
const message={id:'ab',threadId:'cd'}
it('queues pages first and commits only the final Gmail cursor, ignoring drafts',async()=>{
  const read=vi.fn().mockResolvedValueOnce({history:[{messagesAdded:[{message},{message:{...message,id:'dd',labelIds:['DRAFT']}}]}],nextPageToken:'p',historyId:'9007199254740999'})
    .mockResolvedValueOnce({historyId:'9007199254740998'})
  const enqueue=vi.fn()
  const result=await pull(account,read,enqueue)
  expect(enqueue).toHaveBeenCalledWith([message],false)
  expect(read.mock.calls[1][0]).toContain('pageToken=p')
  expect(result.cursor).toBe('9007199254740998')
  expect(result.page).toBeNull()
})
it('does not commit partial failure or malformed pages and resumes rebuild without drafting',async()=>{
  await expect(pull(account,vi.fn().mockResolvedValueOnce({nextPageToken:'a'}).mockRejectedValue(new GmailError(429)),vi.fn())).rejects.toThrow()
  await expect(pull(account,vi.fn().mockResolvedValue({historyId:'1'}),vi.fn())).rejects.toThrow()
  const enqueue=vi.fn()
  const read=vi.fn().mockRejectedValueOnce(new GmailError(404)).mockResolvedValueOnce({historyId:'9007199254741010'})
    .mockResolvedValueOnce({messages:[message],nextPageToken:'p'}).mockResolvedValueOnce({})
  const result=await pull(account,read,enqueue)
  expect(enqueue).toHaveBeenCalledWith([message],true)
  expect(result.cursor).toBe('9007199254741010')
  expect(read.mock.calls[2][0]).toContain('after')
})
const meta={...message,internalDate:'1797048000000',labelIds:['INBOX'],payload:{headers:[
  {name:'From',value:'Alex <alex@example.org>'},{name:'To',value:mailbox},{name:'Subject',value:'Portrait booking'},
  {name:'Authentication-Results',value:'mx.google.com; dmarc=pass header.from=example.org'},
  {name:'Message-ID',value:'<m@example.org>'}
]}}
it('filters before body reads, rejecting recipient changes, blocked mail and bulk',()=>{
  const inspect=(extra:{name:string,value:string}[]=[],blocked:string[]=[])=>inspectThread([{...meta,payload:{headers:[...meta.payload.headers,...extra]}}],message,[mailbox],blocked)
  expect(inspect().messages?.[0].from).toBe('alex@example.org')
  expect(inspect([],['alex@example.org']).messages).toBeUndefined()
  for(const name of ['Reply-To','Cc','Bcc','List-Unsubscribe','From','Auto-Submitted'])
    expect(inspect([{name,value:'other@example.net'}]).messages).toBeUndefined()
  for(const label of ['SPAM','TRASH','DRAFT','CATEGORY_PROMOTIONS'])
    expect(inspectThread([{...meta,labelIds:[label]}],message,[mailbox],[]).messages).toBeUndefined()
})
it('holds if a newer message is filtered out instead of replying to an obsolete message',()=>{
  const newer={...meta,id:'bb',internalDate:'1797048000001',labelIds:['SENT'],
    payload:{headers:[...meta.payload.headers,{name:'List-ID',value:'automated'}]}}
  expect(inspectThread([meta,newer],message,[mailbox],[]).reason).toBeTruthy()
})
it('accepts numeric Gmail wake-up hints without using them as cursors',()=>{
  expect(notification({subscription,message:{data:encoded({emailAddress:mailbox,historyId:421})}},config)).toBe(true)
})
