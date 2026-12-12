import {NextRequest} from 'next/server'
import {afterEach,it,expect,vi} from 'vitest'
import {GET} from '@/app/api/gmail/callback/route'
import {getStoredRefreshToken,saveGmailTokens} from '@/lib/gmailTokens'
vi.mock('@/lib/adminAuthShared',()=>({isValidAdminSession:()=>true}))
vi.mock('@/lib/gmailTokens',()=>({getStoredRefreshToken:vi.fn(),saveGmailTokens:vi.fn()}))
afterEach(()=>{vi.clearAllMocks();vi.unstubAllGlobals()})
async function callback(user:object){
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({access_token:'synthetic'})).mockResolvedValueOnce(Response.json(user)))
  return GET(new NextRequest('https://example.org/?code=synthetic&state=abc',{headers:{cookie:'oauth_state=abc'}}))
}
it('does not replace a mailbox when Google cannot verify its identity',async()=>{
  await callback({email:'example@example.org',email_verified:false})
  expect(saveGmailTokens).not.toHaveBeenCalled()
})
it('can only preserve a refresh token for the same verified account',async()=>{
  await callback({email:'Verified@example.org',email_verified:true})
  expect(getStoredRefreshToken).toHaveBeenCalledWith('verified@example.org')
})
