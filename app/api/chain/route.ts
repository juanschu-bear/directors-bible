import { startChain, stopChain } from '@/lib/idea-chain-actions'
import { apiError } from '@/lib/http'

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { action, idea } = await request.json()
    if (action === 'start') return Response.json(await startChain(typeof idea === 'string' ? idea : undefined))
    if (action === 'stop') return Response.json(await stopChain())
    return Response.json({ error: 'unknown_action' }, { status: 400 })
  } catch (error) { return apiError(error) }
}
