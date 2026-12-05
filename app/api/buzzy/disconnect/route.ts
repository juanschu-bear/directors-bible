import {requireUser} from '@/lib/auth'
import {adminClient} from '@/lib/supabase/admin'
import {apiError} from '@/lib/http'
export async function POST(request:Request){try{if(request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'invalid_origin'},{status:403});const {userId}=await requireUser(),db=adminClient();const {error}=await db.from('buzzy_connections').delete().eq('user_id',userId);if(error)throw error;await db.from('buzzy_oauth_states').delete().eq('user_id',userId);return Response.json({status:'disconnected'})}catch(e){return apiError(e)}}
