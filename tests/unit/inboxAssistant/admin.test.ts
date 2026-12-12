import { NextRequest } from 'next/server'
import { it,expect,vi } from 'vitest'
import { GET,POST } from '@/app/api/admin/inbox-assistant/route'
import { POST as worker } from '@/app/api/inbox-assistant/worker/route'
import { POST as push } from '@/app/api/inbox-assistant/push/route'
import { requireAdmin } from '@/lib/requireAdmin'
vi.mock('@/lib/requireAdmin',()=>({requireAdmin:vi.fn(()=>new Response(null,{status:401}))}))
const req=(data:unknown={})=>new NextRequest('https://example.org/endpoint',{method:'POST',body:JSON.stringify(data)})
it('requires admin and separate worker and push authentication',async()=>{
  for (const route of [GET,POST,worker,push]) expect((await route(req())).status).toBe(401)
})
it('rejects invalid modes, injected targets, secrets or arbitrary recipients',async()=>{
  vi.mocked(requireAdmin).mockReturnValue(null)
  for (const value of [{mode:'send'},{mode:'preview',recipient:'bad'},{id:'abc',retry:true},
    {editing:true,editorId:crypto.randomUUID(),threadId:'abc',draft:'private'}])
    expect((await POST(req(value))).status).toBe(400)
  expect((await POST(req({mode:'live'}))).status).toBe(409)
})
