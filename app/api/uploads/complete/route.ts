import { completeUpload } from '@/lib/direct-uploads'
import { apiError } from '@/lib/http'
import { revalidatePath } from 'next/cache'
export const maxDuration = 120
export async function POST(request: Request) {
 try {
  if(request.headers.get('origin')!==new URL(request.url).origin) return Response.json({error:'invalid_origin'},{status:403})
  const {uploadId}=await request.json()
  const result=await completeUpload(uploadId)
  revalidatePath('/[lang]','layout')
  return Response.json(result,{headers:{'Cache-Control':'private, no-store'}})
 } catch(error) {return apiError(error)}
}
