import { expect,it,vi } from 'vitest'
import { getValidTokens } from '@/lib/gmailTokens'
const state=vi.hoisted(()=>({upsert:vi.fn(),update:vi.fn()}))
vi.mock('@/lib/supabaseServer',()=>({createSupabaseServerClient:()=>({from:()=>({
  select:()=>({eq:()=>({maybeSingle:async()=>({data:state.update.mock.calls.length?null:{access_token:'old',refresh_token:'test',expiry_date:1,email:'studio@example.org',updated_at:'2026-12-01'}})})}),
  ...state,
})})}))
it('an in-flight refresh cannot recreate a disconnected account',async()=>{
  const query={eq:()=>query,select:()=>({maybeSingle:async()=>({data:null})})}
  state.update.mockReturnValue(query)
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({access_token:'synthetic'})))
  try {
    expect(await getValidTokens()).toBeNull()
    expect(state.upsert).not.toHaveBeenCalled()
  } finally {vi.unstubAllGlobals()}
})
