import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { connection } from 'next/server'
import { supabaseConfig } from './config'
import type { Database } from './database.types'
export async function createClient() {
  await connection()
  const store = await cookies()
  const { url, key } = supabaseConfig()
  return createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        try { values.forEach(({ name, value, options }) => store.set(name, value, options)) }
        catch { /* Server Component: proxy refreshes and persists cookies. */ }
      },
    },
  })
}
