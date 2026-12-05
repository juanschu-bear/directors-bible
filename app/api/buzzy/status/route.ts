import {requireUser} from '@/lib/auth'
import {adminClient} from '@/lib/supabase/admin'
import {apiError} from '@/lib/http'
export async function GET(){try{const {userId}=await requireUser();const {data,error}=await adminClient().from('buzzy_connections').select('status,expires_at,updated_at').eq('user_id',userId).maybeSingle();if(error)throw error;return Response.json(data??{status:'disconnected'},{headers:{'Cache-Control':'no-store'}})}catch(e){return apiError(e)}}
