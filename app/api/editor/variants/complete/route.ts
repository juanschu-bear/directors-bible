import { revalidatePath } from 'next/cache'
import { editorError, editorUser } from '@/lib/editor-auth'
import { completeVariant } from '@/lib/variants'
export const maxDuration = 120
export async function POST(request: Request) {
  try {
    const user = editorUser(request)
    const { id } = await request.json()
    const result = await completeVariant(user, id)
    revalidatePath('/[lang]', 'layout')
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return editorError(error) }
}
