import {requireUser} from '@/lib/auth'
import {completeConnection} from '@/lib/buzzy/oauth'
import {apiError} from '@/lib/http'
export async function GET(request:Request){try{const {userId}=await requireUser();await completeConnection(userId,new URL(request.url));return Response.json({status:'connected'},{headers:{'Cache-Control':'no-store'}})}catch(e){return apiError(e)}}
