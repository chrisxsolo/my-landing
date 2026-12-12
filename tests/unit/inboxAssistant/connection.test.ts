import { it, expect, vi, afterEach } from 'vitest'
import { connect } from '@/lib/inboxAssistant/connection'
import { getValidTokens } from '@/lib/gmailTokens'
vi.mock('@/lib/gmailTokens',()=>({getValidTokens:vi.fn()}))
afterEach(()=>vi.unstubAllGlobals())
it('refuses a mismatched profile before watching or reading mail',async()=>{
  vi.mocked(getValidTokens).mockResolvedValue({access_token:'synthetic',email:'studio@example.org',expiry_date:0,refresh_token:null})
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({emailAddress:'other@example.org'})))
  vi.stubGlobal('fetch',fetcher)
  await expect(connect('studio@example.org',false)).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(1)
})
it('prohibits Gmail draft redirects',async()=>{
  const {createGmailFollowUpClient}=await import('@/lib/inquiryFollowUp/gmailClient')
  const fetcher=vi.fn().mockResolvedValue(Response.json({id:'d',message:{id:'m'}}))
  vi.stubGlobal('fetch',fetcher)
  await createGmailFollowUpClient('synthetic').createDraft('raw','abc')
  expect(fetcher).toHaveBeenCalledWith('https://gmail.googleapis.com/gmail/v1/users/me/drafts',expect.objectContaining({redirect:'error'}))
})
it('checks draft metadata across pages and never treats incomplete results as clear',async()=>{
  const {draftThreads}=await import('@/lib/inboxAssistant/connection')
  const read=vi.fn().mockResolvedValueOnce({drafts:[{id:'one',message:{threadId:'abc'}}],nextPageToken:'p'})
    .mockResolvedValueOnce({drafts:[{id:'two',message:{threadId:'def'}}]})
  expect((await draftThreads(read)).get('two')).toBe('def')
  expect(read.mock.calls[1][0]).toContain('pageToken=p')
  await expect(draftThreads(vi.fn().mockResolvedValue({nextPageToken:'same'}))).rejects.toThrow()
})
