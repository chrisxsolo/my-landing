import { after,type NextRequest,NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/requireAdmin'
import { activate,edit,pause,retry,status } from '@/lib/inboxAssistant/admin'
import { configuration } from '@/lib/inboxAssistant/auth'
import { runWorker } from '@/lib/inboxAssistant/worker'

export const maxDuration=60
export const dynamic='force-dynamic'
const fail=(error:string,status=409)=>NextResponse.json({error},{status})
const id=z.int().positive()
const editor={editorId:z.uuid(),editing:z.boolean()}
const action=z.union([
  z.strictObject({mode:z.enum(['off','preview','live'])}),
  z.strictObject({id:z.uuid(),retry:z.literal(true)}),
  z.strictObject({id:z.uuid(),inquiryId:id}),
  z.strictObject({...editor,inquiryId:id}),
  z.strictObject({...editor,threadId:z.string().regex(/^[a-f0-9]{1,40}$/i)}),
])

export async function GET(req:NextRequest) {
  const deny=requireAdmin(req)
  if (deny) return deny
  const param=req.nextUrl.searchParams.get('inquiryId')
  if (param!==null && !id.safeParse(Number(param)).success) return fail('Invalid inquiry.',400)
  try {
    return NextResponse.json(await status(param?Number(param):undefined),{headers:{'Cache-Control':'private, no-store'}})
  } catch { return fail('Assistant status unavailable.',503) }
}

export async function POST(req:NextRequest) {
  const deny=requireAdmin(req)
  if (deny) return deny
  const parsed=action.safeParse(await req.json().catch(()=>null))
  if (!parsed.success) return fail('Invalid assistant action.',400)
  const input=parsed.data
  try {
    if ('mode' in input && input.mode==='off') {
      await pause()
      return NextResponse.json({ok:true})
    }
    const config=configuration()
    if (!config) return fail('Complete Cloud and Gmail setup first.')
    if ('editing' in input) {
      const target='inquiryId' in input?'i:'+input.inquiryId:'t:'+input.threadId
      await edit(config.mailbox,input.editorId,target,input.editing)
      return NextResponse.json({ok:true})
    }
    if ('mode' in input) {
      if (input.mode==='off' || !await activate(config.mailbox,input.mode)) return fail('Check preview, budget and authorization.')
    } else if (!await retry(config.mailbox,input.id,'inquiryId' in input?input.inquiryId:undefined)) {
      return fail('This conversation needs a fresh review.')
    }
    after(()=>runWorker(config))
    return NextResponse.json({ok:true})
  } catch { return fail('Could not apply the change. Check Gmail and refresh status.',503) }
}
