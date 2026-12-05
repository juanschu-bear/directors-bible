import 'server-only'
import { cache } from 'react'
import { createClient } from './supabase/server'
export class AuthenticationError extends Error {
  constructor() { super('Authentication required'); this.name = 'AuthenticationError' }
}
export const requireUser = cache(async () => {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims?.sub) throw new AuthenticationError()
  return { supabase, userId: data.claims.sub }
})
