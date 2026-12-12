import { createPublicKey, verify, timingSafeEqual, type JsonWebKey } from 'node:crypto'
import { z } from 'zod'

type Push = { mailbox:string; subscription:string; audience:string; service:string }
const MAX_AGE = 60 * 60 * 1000
type Key = JsonWebKey & { kid?:string; alg?:string }
let cache: {until:number; keys:Key[]} | undefined

async function googleKeys() {
  if (cache && cache.until > Date.now()) return cache.keys
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
    redirect:'error', cache:'no-store', signal:AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error('Key verification unavailable')
  const {keys} = await res.json() as {keys:Key[]}
  const age = Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 60)
  cache = {keys, until: Date.now()+Math.min(MAX_AGE,age*1000)}
  return keys
}

const decode = (s:string) => JSON.parse(Buffer.from(s,'base64url').toString('utf8'))

export async function verifyPush(header:string|null, config:Push, keys=googleKeys) {
  if (!header || header.length>8192 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(header)) return false
  const [head,payload,sig] = header.slice(7).split('.')
  try {
    const {alg,kid} = decode(head)
    if (alg!=='RS256' || typeof kid!=='string') return false
    const key = (await keys()).find(k=>k.kid===kid && k.alg===alg && k.kty==='RSA')
    if (!key || Buffer.from(sig,'base64url').toString('base64url')!==sig) return false
    if (!verify('RSA-SHA256',Buffer.from(head+'.'+payload),createPublicKey({key,format:'jwk'}),Buffer.from(sig,'base64url'))) return false
    const claims = decode(payload)
    return ['https://accounts.google.com','accounts.google.com'].includes(claims.iss)
      && claims.aud===config.audience && claims.email_verified===true && claims.email===config.service
      && Number.isSafeInteger(claims.exp) && claims.exp>Date.now()/1000
      && (claims.iat===undefined || claims.iat<=Date.now()/1000+60)
  } catch { return false }
}

export function notification(value:unknown, config:Push) {
  const event=z.object({subscription:z.literal(config.subscription),message:z.object({data:z.string().max(2048)})}).safeParse(value)
  if (!event.success) return false
  try {
    const body=decode(event.data.message.data)
    return typeof body.emailAddress==='string' && body.emailAddress.toLowerCase()===config.mailbox
      && ((typeof body.historyId==='string' && /^\d{1,30}$/.test(body.historyId))
        || (Number.isInteger(body.historyId) && body.historyId>0))
  } catch { return false }
}

export function workerAuthorized(header:string|null) {
  const key = process.env.INBOX_WORKER_SECRET
  if (!key || key.length<32 || !header) return false
  const expected=Buffer.from('Bearer '+key), actual=Buffer.from(header)
  return actual.length===expected.length && timingSafeEqual(actual,expected)
}

export function configuration() {
  const mailbox=process.env.INBOX_MAILBOX?.toLowerCase()
  const service=process.env.INBOX_PUSH_SERVICE_ACCOUNT
  const topic=process.env.INBOX_TOPIC, subscription=process.env.INBOX_SUBSCRIPTION
  const origin=process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/,'')
  if (!mailbox || !z.email().safeParse(mailbox).success || !service?.endsWith('.iam.gserviceaccount.com')
    || !topic?.match(/^projects\/[a-z][a-z0-9-]+\/topics\/[\w.-]+$/)
    || !subscription?.match(/^projects\/[a-z][a-z0-9-]+\/subscriptions\/[\w.-]+$/)
    || topic.split('/')[1]!==subscription.split('/')[1] || !origin?.match(/^https:\/\/(www\.)?soloxsnaps\.com$/)
    || (process.env.INBOX_WORKER_SECRET?.length??0)<32 || !process.env.GOOGLE_CLIENT_ID
    || process.env.INBOX_WATCH_APPROVED!=='true' || process.env.VERCEL_ENV!=='production') return null
  return {mailbox,service,topic,subscription,audience:origin+'/api/inbox-assistant/push'}
}
