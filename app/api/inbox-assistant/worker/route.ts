import { scheduledBookings } from "@/lib/crmOrchestration/store"
import { configuration,workerAuthorized } from '@/lib/inboxAssistant/auth'
import { runWorker } from '@/lib/inboxAssistant/worker'

export const maxDuration=60

export async function POST(req:Request) {
  if (!workerAuthorized(req.headers.get('authorization'))) return new Response(null,{status:401})
  const config=configuration()
  if (config) {
    const until = Date.now() + 52000
    await runWorker(config)
    await scheduledBookings(config.mailbox, until)
  }
  return new Response(null,{status:204})
}
