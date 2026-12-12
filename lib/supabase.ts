import { createClient } from '@supabase/supabase-js'

import { browserSessionLock } from "./browserSessionLock";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  typeof window !== 'undefined' && navigator.locks ? { auth: { lock: browserSessionLock } } : undefined
)
