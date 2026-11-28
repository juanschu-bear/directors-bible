import {requireUser} from '@/lib/auth'
import {beginConnection} from '@/lib/buzzy/oauth'
import {apiError} from '@/lib/http'
export async function POST(request:Request){try{if(request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'invalid_origin'},{status:403});const {userId}=await requireUser();return Response.json({url:await beginConnection(userId)})}catch(e){return apiError(e)}}
