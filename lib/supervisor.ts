import 'server-only'
import {start} from 'workflow/api'
import {z} from 'zod'
import {requireUser} from './auth'
import {adminClient} from './supabase/admin'
import {checkMedia} from '../workflows/supervisor'
export async function enqueueCheck(tryId:string,userId:string){
 const db=adminClient()
 const {error:te}=await db.from('tries').select('id').eq('id',tryId).eq('user_id',userId).single();if(te)throw te
 const {data:active}=await db.from('supervisor_runs').select('*').eq('try_id',tryId).in('status',['pending','running']).maybeSingle();if(active){if(Date.now()-new Date(active.created_at).getTime()<15*60*1000)return active;await db.from('supervisor_runs').update({status:'failed',error:'check_timed_out'}).eq('id',active.id)}
 const {data,error}=await db.from('supervisor_runs').insert({user_id:userId,try_id:tryId}).select().single();if(error)throw error
 try{const run=await start(checkMedia,[data.id]);const {error:ue}=await db.from('supervisor_runs').update({workflow_id:run.runId}).eq('id',data.id);if(ue)throw ue;return {...data,workflow_id:run.runId}}
 catch{await db.from('supervisor_runs').update({status:'failed',error:'dispatch_failed'}).eq('id',data.id);throw new Error('check_dispatch_failed')}
}
export async function readCheckResults(tryId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('supervisor_runs').select('*').eq('try_id',z.uuid().parse(tryId)).order('created_at',{ascending:false});if(error)throw error;return data
}
