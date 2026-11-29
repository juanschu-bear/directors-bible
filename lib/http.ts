import {ElevenError} from './elevenlabs/client'
import { unstable_rethrow } from 'next/navigation'
import { AuthenticationError } from './auth'
export function apiError(error: unknown) {
  unstable_rethrow(error)
  if(error instanceof ElevenError)return Response.json({error:error.code},{status:error.status,headers:{'Cache-Control':'no-store'}})
  if (error instanceof AuthenticationError) return Response.json({ error: 'unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  console.error('API request failed', error instanceof Error ? error.name : 'database_error')
  return Response.json({ error: 'request_failed' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
}
