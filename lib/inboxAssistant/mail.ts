import { classifyMessage, type GmailMeta } from '@/lib/inquiryFollowUp/evidence'
import { getHeader, parseSenderAddress } from '@/lib/gmailSyncHelpers'
import { extractEmailText, type GmailMimePart } from '@/lib/gmailBodyText'
import { gmailId, type Ref } from './history'
import type { Mail } from './types'

type Inspection = {messages?:Mail[]; reason?:string}
const unsafe = 'Check sender, authentication and recipients in Gmail.'
const automated = /^(?:noreply|no-reply|donotreply|do-not-reply|notify|notifications?|newsletter|mailer|postmaster|bounces?|mailer-daemon|updates)@|@(?:[^@]+\.)?(?:mailchimp\.com|sendgrid\.net|stripe\.com|venmo\.com|paypal\.com)$/i
const provider = /@(?:[^@]+\.)?(?:pixiesetmail|honeybook|docusign|pandadoc|hellosign)\.(?:com|net)$/i
const systemSubject = /unsubscribe|opt.out|view.in.browser|update.*preference|^\s*(?:automatic reply|out of office|auto.?reply|undeliverable|delivery status notification)\b/i

function address(value:string) {
  if (/[\r\n,;:]/.test(value) || (value.match(/@/g)??[]).length!==1) return null
  return parseSenderAddress(value)
}
function authenticated(result:string, from:string) {
  const domain=from.split('@')[1]
  const dmarc=result.match(/\bdmarc=pass\b[^;]*?\bheader\.from=([^;\s]+)/i)?.[1]
  return /^mx\.google\.com\s*;/i.test(result.trim()) && dmarc?.toLowerCase()===domain
}

function inspect(meta:GmailMeta, aliases:string[], blocked:string[]):Mail|string|null {
  const headers=meta.payload?.headers??[]
  const h=(name:string)=>getHeader(headers,name)
  const labels=meta.labelIds??[]
  if (labels.some(label=>['TRASH','SPAM','DRAFT'].includes(label))) return null
  const from=address(h('From')), to=address(h('To'))
  if (from && provider.test(from)) return 'Check provider evidence in Sync All.'
  if (headers.some(v=>/^(list-|x-campaign|x-mailgun|feedback-id)/i.test(v.name)) ||
    /bulk|list|junk/i.test(h('Precedence')) || systemSubject.test(h('Subject')) ||
    labels.some(l=>/^CATEGORY_(PROMOTIONS|SOCIAL|FORUMS)$/.test(l))) return null
  const duplicate=['from','to','subject','message-id','reply-to'].some(name=>
    headers.filter(v=>v.name.toLowerCase()===name).length>1)
  if (duplicate || !from || !to || h('Cc') || h('Bcc') || h('Resent-To') ||
    (h('Reply-To') && address(h('Reply-To'))!==from)) return unsafe
  const sent=labels.includes('SENT')
  const other=sent?to:from
  if (blocked.includes(other) || aliases.includes(other) || automated.test(other)) return null
  if (!aliases.includes(sent?from:to)) return unsafe
  const entry=classifyMessage(meta,other,aliases)
  if (!entry || !['sent','inbound'].includes(entry.kind)) return null
  if (!sent && !authenticated(h('Authentication-Results'),from)) return unsafe
  if (!gmailId(meta.id) || !meta.threadId || !Number.isFinite(entry.atMs)) return unsafe
  return {id:meta.id,threadId:meta.threadId,from,to,sent,draft:false,subject:entry.subject,
    at:new Date(entry.atMs).toISOString(),rfcId:h('Message-ID'),references:h('References'),text:''}
}

export function inspectThread(metas:GmailMeta[], ref:Ref, aliases:string[], blocked:string[]):Inspection {
  const messages:Mail[]=[]
  const current=metas.find(m=>m.id===ref.id)
  if (!current || current.labelIds?.includes('DRAFT')) return {}
  const target=inspect(current,aliases,blocked)
  if (!target) return {}
  if (typeof target==='string') return {reason:target}
  for (const meta of metas) {
    if (meta.threadId!==ref.threadId) return {reason:unsafe}
    if (meta.labelIds?.includes('DRAFT')) {
      messages.push({...target,id:meta.id,draft:true,sent:false,text:''})
      continue
    }
    const mail=inspect(meta,aliases,blocked)
    if (!mail && Number(meta.internalDate)>=Number(current.internalDate) &&
        !meta.labelIds?.some(l=>['SPAM','TRASH'].includes(l))) return {reason:unsafe}
    if (typeof mail==='string') return {reason:mail}
    if (mail && (mail.sent?mail.to:mail.from)!==(target.sent?target.to:target.from)) return {reason:unsafe}
    if (mail) messages.push(mail)
  }
  return {messages:messages.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))}
}

type Part=GmailMimePart & {filename?:string;headers?:{name:string;value:string}[]}
function bodyOnly(part:Part):GmailMimePart {
  if (part.filename || /^attachment/i.test(getHeader(part.headers??[],'content-disposition')) ||
      /^message\//i.test(part.mimeType??'')) return {}
  return {mimeType:part.mimeType,body:part.body,parts:part.parts?.map(bodyOnly)}
}

export function selectedText(payload:Part) {
  return extractEmailText(bodyOnly(payload),4000)
    .split(/\n(?:On .{1,400} wrote:|>+|[- ]+Original Message[- ]+|[- ]+Forwarded message[- ]+)/i)[0].trim()
}
