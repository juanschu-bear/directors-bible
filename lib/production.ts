import 'server-only'
import {listPrices} from './prices'
import {modelSpec} from './buzzy/contracts'
import {requireUser} from './auth'
import {getProjectId} from './projects'
import {BuzzyConnector} from './buzzy/connector'
import {normalizeCatalog} from './buzzy/catalog-adapter'
import {adminClient} from './supabase/admin'
export async function listModels(kind?:'image'|'clip'|'voice'){
 const {supabase}=await requireUser();let q=supabase.from('model_catalog').select('*').order('name');if(kind)q=q.eq('kind',kind);const {data,error}=await q;if(error)throw error;const prices=await listPrices();return data.map(m=>({...m,spec:{...modelSpec.parse(m.spec),prices:prices.filter(p=>p.model===m.id).map(p=>({resolution:p.resolution,credits:p.credits,per:p.per}))}}))
}
export async function syncModels(){
 const {userId}=await requireUser(),raw=await new BuzzyConnector(userId).call('list_model',{})
 const models=normalizeCatalog(raw)
 const {data,error}=await adminClient().from('model_catalog').upsert(models.map(m=>({id:m.id,user_id:userId,name:m.name,kind:m.kind,spec:m,raw:JSON.parse(JSON.stringify(raw)),synced_at:new Date().toISOString()})),{onConflict:'id,user_id'}).select();if(error)throw error;return data
}
export async function listJobs(projectId?:string){const {supabase}=await requireUser();const {data,error}=await supabase.from('production_jobs').select('*,tries(*)').eq('project_id',await getProjectId(projectId)).order('created_at',{ascending:false});if(error)throw error;return data.map(j=>({...j,tries:j.tries.map(t=>({...t,quotedCredits:j.credits,actualCredits:t.actual_credits,creditDifference:t.actual_credits===null?null:t.actual_credits-j.credits}))}))}
export async function creditLedger(projectId?:string){const {supabase}=await requireUser(),id=await getProjectId(projectId);const {data,error}=await supabase.from('credit_ledger').select('*').eq('project_id',id).order('created_at',{ascending:false});if(error)throw error;const {data:p,error:pe}=await supabase.from('projects').select('monthly_credit_limit').eq('id',id).single();if(pe)throw pe;const month=new Date().toISOString().slice(0,7);return {entries:data,limit:p.monthly_credit_limit,used:data.filter(r=>r.created_at.startsWith(month)&&r.status!=='released').reduce((s,r)=>s+r.amount,0)}}
