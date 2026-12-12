import { getValidTokens } from '@/lib/gmailTokens'
import { signatureHtmlToText } from '@/lib/gmailSignature'
import { createGmailFollowUpClient } from '@/lib/inquiryFollowUp/gmailClient'
import { type GmailMeta } from '@/lib/inquiryFollowUp/evidence'
import { type GmailMimePart } from '@/lib/gmailBodyText'
import { cursor, GmailError, gmailId } from './history'
import { selectedText } from './mail'

const ROOT='https://gmail.googleapis.com/gmail/v1/users/me'
const requestOptions={redirect:'error',cache:'no-store'} as const

async function scopes(token:string,live:boolean) {
  const res=await fetch('https://oauth2.googleapis.com/tokeninfo',{
    ...requestOptions,method:'POST',body:new URLSearchParams({access_token:token}),signal:AbortSignal.timeout(7000),
  })
  if (!res.ok) throw new GmailError(res.status)
  const {aud,scope}=await res.json() as {aud:string;scope:string}
  const granted=scope?.split(/\s+/)
  if (!aud || aud!==process.env.GOOGLE_CLIENT_ID || !granted?.includes('https://www.googleapis.com/auth/gmail.readonly')
    || (live && !granted.includes('https://www.googleapis.com/auth/gmail.compose'))) throw new GmailError(403)
}

type Alias={sendAsEmail:string;signature?:string;verificationStatus?:string}
export async function connect(mailbox:string,live:boolean) {
  const tokens=await getValidTokens()
  if (!tokens || tokens.email.toLowerCase()!==mailbox) throw new GmailError(401)
  const token=tokens.access_token
  async function read<T>(path:string):Promise<T> {
    if (!/^\/(profile$|drafts\?|history\?|messages\?|messages\/[a-f0-9]+\?|threads\/[a-f0-9]+\?|settings\/sendAs$)/i.test(path))
      throw new Error('Invalid Gmail path')
    const res=await fetch(ROOT+path,{...requestOptions,headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)})
    if (!res.ok) throw new GmailError(res.status)
    return res.json()
  }
  const profile=await read<{emailAddress:string;historyId:string}>('/profile')
  if (profile.emailAddress?.toLowerCase()!==mailbox) throw new GmailError(401)
  await scopes(token,live)
  const {sendAs}=await read<{sendAs:Alias[]}>('/settings/sendAs')
  const primary=sendAs.find(a=>a.sendAsEmail.toLowerCase()===mailbox && a.verificationStatus!=='pending')
  if (!primary) throw new GmailError(403)
  const html=primary.signature?.trim()
  return {
    baseline:cursor(profile.historyId),read,aliases:sendAs.map(a=>a.sendAsEmail.toLowerCase()),
    signature:async()=>html ? {html,text:signatureHtmlToText(html)} : null,
    renew:(topic:string)=>watch(token,topic),
    async thread(id:string) {
      if (!gmailId(id)) throw new Error('Invalid thread')
      const result=await read<{messages:GmailMeta[]}>(`/threads/${id}?format=metadata`)
      return result.messages
    },
    async body(id:string) {
      if (!gmailId(id)) throw new Error('Invalid message')
      const {payload}=await read<{payload:GmailMimePart}>(`/messages/${id}?format=full`)
      return selectedText(payload)
    },
    drafts:()=>draftThreads(read),
    create:createGmailFollowUpClient(token).createDraft,
  }
}

async function watch(token:string,topicName:string) {
  const response=await fetch(ROOT+'/watch',{...requestOptions,method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({topicName}),signal:AbortSignal.timeout(8000)})
  if (!response.ok) throw new GmailError(response.status)
  const data=await response.json()
  cursor(data.historyId)
  if (!(Number(data.expiration)>Date.now())) throw new GmailError(503)
  return new Date(Number(data.expiration)).toISOString()
}

export type Connection=Awaited<ReturnType<typeof connect>>


type DraftPage={drafts?:{id:string;message:{threadId:string}}[];nextPageToken?:string}

// Gmail may replace a draft's message ID on edit. Check the stable draft
// IDs and their threads independently of the visible message list.
export async function draftThreads(read:(path:string)=>Promise<DraftPage>) {
  const map=new Map<string,string>()
  const params=new URLSearchParams({maxResults:'500',fields:'nextPageToken,drafts(id,message/threadId)'})
  for (let n=0;n<5;n++) {
    const page=await read('/drafts?'+params)
    for (const draft of page.drafts??[]) {
      if (!draft.id || !gmailId(draft.message?.threadId)) throw new Error('Incomplete Gmail draft metadata')
      map.set(draft.id,draft.message.threadId)
    }
    if (!page.nextPageToken) return map
    params.set('pageToken',page.nextPageToken)
  }
  throw new Error('Check draft volume in Gmail')
}
