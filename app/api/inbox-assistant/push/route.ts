import { after } from 'next/server'
import { configuration,notification,verifyPush } from '@/lib/inboxAssistant/auth'
import { accounts,db } from '@/lib/inboxAssistant/store'
import { runWorker } from '@/lib/inboxAssistant/worker'

export const maxDuration=60

export async function POST(req:Request) {
  const config=configuration()
  if (!config || !await verifyPush(req.headers.get('authorization'),config)) return new Response(null,{status:401})
  if (Number(req.headers.get('content-length'))>16384 || !notification(await req.json().catch(()=>null),config))
    return new Response(null,{status:400})
  // Coalesce signals. Only history.list can advance a cursor. pg_cron
  // replays from that checkpoint even if this process dies after the ACK.
  const {data,error}=await db().from(accounts).update({signal:crypto.randomUUID()})
    .eq('mailbox',config.mailbox).neq('mode','off').select('mailbox')
  if (error) return new Response(null,{status:503})
  if (data.length) after(()=>runWorker(config))
  return new Response(null,{status:204})
}
