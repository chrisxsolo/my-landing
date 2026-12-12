export type Mail = {
  id: string; threadId: string; at: string; from: string; to: string; subject: string
  rfcId: string; references: string; text: string; sent: boolean; draft: boolean
}

export type Context = {
  mailbox: string; jobId: string; lease: string; mode: 'preview' | 'live'
  messageId: string; threadId: string; linkedId: number | null; messages: Mail[]
  guard: () => Promise<void>
  signature: () => Promise<{html:string; text:string} | null>
}

export type Account = {
  mailbox: string; mode: Context['mode'] | 'off'; generation: string
  activated_at: string; last_sync: string | null; cursor: string
  page: string | null; rebuild: string | null; lease: string
  renewed_at: string | null; watch_expires: string | null; failures: number
  issue: string | null; signal: string
}

export type Job = {
  id: string; mailbox: string; message_id: string; thread_id: string; generation: string
  attempts: number; recovery: boolean; inquiry_id: number | null; manual: boolean
  state: string; reason: string | null; draft_id: string | null; candidates: number[]
  uncertain: boolean; cost: number | null
}
