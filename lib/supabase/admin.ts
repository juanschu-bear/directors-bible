import 'server-only'
import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
/** Server background operations only. Callers must independently authorize every target. */
export function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!key || !url) throw new Error('Missing server Supabase configuration')
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
