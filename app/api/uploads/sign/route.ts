import { beginUpload } from '@/lib/direct-uploads'
import { apiError } from '@/lib/http'
export async function POST(request: Request) {
 try {
  if(request.headers.get('origin')!==new URL(request.url).origin) return Response.json({error:'invalid_origin'},{status:403})
  return Response.json(await beginUpload(await request.json()),{headers:{'Cache-Control':'private, no-store'}})
 } catch(error) {return apiError(error)}
}
