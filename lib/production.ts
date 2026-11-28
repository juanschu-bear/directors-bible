import 'server-only'
import {requireUser} from './auth'
import {getProjectId} from './projects'
import {BuzzyConnector} from './buzzy/connector'
import {modelSpec} from './buzzy/contracts'
import {adminClient} from './supabase/admin'
import {z} from 'zod'
export async function listModels(kind?:'image'|'clip'){
 const {supabase}=await requireUser();let q=supabase.from('model_catalog').select('*').order('name');if(kind)q=q.eq('kind',kind);const {data,error}=await q;if(error)throw error;return data
}
export async function syncModels(){
 const {userId}=await requireUser(),raw=await new BuzzyConnector(userId).call('list_model',{})
 // Never infer a price from model prose. Unknown provider schemas fail closed until adapted.
 const models=z.object({models:z.array(modelSpec).min(1)}).parse(raw).models
 const {data,error}=await adminClient().from('model_catalog').upsert(models.map(m=>({id:m.id,user_id:userId,name:m.name,kind:m.kind,spec:m,raw:JSON.parse(JSON.stringify(raw)),synced_at:new Date().toISOString()})),{onConflict:'id,user_id'}).select();if(error)throw error;return data
}
export async function listJobs(projectId?:string){const {supabase}=await requireUser();const {data,error}=await supabase.from('production_jobs').select('*,tries(*)').eq('project_id',await getProjectId(projectId)).order('created_at',{ascending:false});if(error)throw error;return data}
export async function creditLedger(projectId?:string){const {supabase}=await requireUser(),id=await getProjectId(projectId);const {data,error}=await supabase.from('credit_ledger').select('*').eq('project_id',id).order('created_at',{ascending:false});if(error)throw error;const {data:p,error:pe}=await supabase.from('projects').select('monthly_credit_limit').eq('id',id).single();if(pe)throw pe;const month=new Date().toISOString().slice(0,7);return {entries:data,limit:p.monthly_credit_limit,used:data.filter(r=>r.created_at.startsWith(month)&&r.status!=='released').reduce((s,r)=>s+r.amount,0)}}
