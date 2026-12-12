import { configuration,workerAuthorized } from '@/lib/inboxAssistant/auth'
import { runWorker } from '@/lib/inboxAssistant/worker'

export const maxDuration=60

export async function POST(req:Request) {
  if (!workerAuthorized(req.headers.get('authorization'))) return new Response(null,{status:401})
  const config=configuration()
  if (config) await runWorker(config)
  return new Response(null,{status:204})
}
