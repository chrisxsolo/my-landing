import type { Account } from './types'

export class GmailError extends Error {
  constructor(readonly status:number) { super('Gmail unavailable') }
}
export type Ref = {id:string;threadId:string}
type Page = {
  historyId?:string; nextPageToken?:string; messages?:Ref[]
  history?:{messagesAdded?:{message:Ref & {labelIds?:string[]}}[]}[]
}
type Progress = Pick<Account,'page'|'cursor'|'activated_at'|'last_sync'|'rebuild'>
export const gmailId = (value:string) => typeof value==='string' && /^[a-f0-9]{1,40}$/i.test(value)
export function cursor(value:unknown, prior='0') {
  if (typeof value!=='string' || !/^\d{1,30}$/.test(value) || BigInt(value)<BigInt(prior)) throw new Error('Invalid Gmail cursor')
  return value
}

function path(a:Progress) {
  const q=new URLSearchParams({maxResults:'100'})
  if (a.page) q.set('pageToken',a.page)
  if (a.rebuild) {
    const start=Math.max(Date.parse(a.activated_at),Date.parse(a.last_sync??a.activated_at)-86400000)
    q.set('q','after:'+Math.floor(start/1000))
    return '/messages?'+q
  }
  q.set('startHistoryId',a.cursor)
  q.set('historyTypes','messageAdded')
  return '/history?'+q
}

// Page tokens are checkpoints only. A dropped page is replayed against the same
// cursor and inserts are idempotent. Capture a fresh baseline BEFORE gap listing.
export async function pull(a:Progress, read:(path:string)=>Promise<Page>, enqueue:(batch:Ref[],gap:boolean)=>Promise<void>) {
  let progress={...a}
  for (let n=0;n<5;n++) {
    let data:Page
    try { data=await read(path(progress)) }
    catch (err) {
      if (!(err instanceof GmailError) || err.status!==404 || progress.rebuild) throw err
      progress={...progress,rebuild:cursor((await read('/profile')).historyId,a.cursor),page:null}
      continue
    }
    const rows=progress.rebuild ? data.messages??[] : (data.history??[]).flatMap(h=>
      (h.messagesAdded??[]).map(m=>m.message).filter(m=>!m.labelIds?.includes('DRAFT')))
    if (rows.some(m=>!gmailId(m.id)||!gmailId(m.threadId))) throw new Error('Malformed Gmail batch')
    if (rows.length) await enqueue(rows.map(({id,threadId})=>({id,threadId})),!!progress.rebuild)
    if (!data.nextPageToken) return {cursor:progress.rebuild??cursor(data.historyId,a.cursor),page:null,rebuild:null}
    progress={...progress,page:data.nextPageToken}
  }
  return {page:progress.page,cursor:a.cursor,rebuild:progress.rebuild}
}
