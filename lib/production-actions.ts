'use server'
import {z} from 'zod'
import {start} from 'workflow/api'
import {requireUser} from './auth'
import {adminClient} from './supabase/admin'
import {getProjectId} from './projects'
import {generationInput,modelSpec,estimate} from './buzzy/contracts'
import {produceMedia} from '../workflows/production'
import {listPrices} from './prices'
import {syncModels as sync} from './production'
export async function syncModelCatalog(){return sync()}
export async function setMonthlyCreditLimit(projectId:string,limit:number){const {supabase}=await requireUser();const {data,error}=await supabase.from('projects').update({monthly_credit_limit:z.number().nonnegative().max(1000000).parse(limit)}).eq('id',z.uuid().parse(projectId)).select().single();if(error)throw error;return data}
export async function quoteGeneration(input:z.input<typeof generationInput>){
 const p=generationInput.parse(input),{supabase,userId}=await requireUser(),projectId=await getProjectId(p.projectId)
 const {data:m,error}=await supabase.from('model_catalog').select('*').eq('id',p.model).single();if(error)throw error
 if(Date.now()-new Date(m.synced_at).getTime()>86400000)throw new Error('model_catalog_stale')
 const model=modelSpec.parse({...m.spec as object,prices:(await listPrices()).filter(v=>v.model===p.model)});if(input.maxAttempts===undefined)p.maxAttempts=model.kind==='image'?3:1;const credits=estimate(model,p)
 if(p.shotId){const {error}=await supabase.from('shots').select('id').eq('id',p.shotId).eq('project_id',projectId).is('archived_at',null).single();if(error)throw error}
 if(p.blockId){const {error}=await supabase.from('video_blocks').select('id').eq('id',p.blockId).eq('project_id',projectId).single();if(error)throw error;if(model.kind!=='clip')throw new Error('block_requires_clip')}
 if(p.assetViewId){const {data:v,error}=await supabase.from('asset_views').select('asset_id').eq('id',p.assetViewId).is('deleted_at',null).single();if(error)throw error;const {error:le}=await supabase.from('project_assets').select('asset_id').eq('asset_id',v.asset_id).eq('project_id',projectId).single();if(le)throw le;if(model.kind!=='image')throw new Error('view_requires_image')}
 for(const path of p.references){if(!path.startsWith(userId+'/'))throw new Error('foreign_reference');const {error}=await supabase.storage.from('production-media').info(path);if(error)throw error}
 const {data,error:je}=await adminClient().from('production_jobs').insert({user_id:userId,project_id:projectId,kind:model.kind,shot_id:p.shotId,asset_view_id:p.assetViewId,block_id:p.blockId,model:p.model,prompt:p.prompt,parameters:{resolution:p.resolution,aspect_ratio:p.aspectRatio,...p.duration?{duration:p.duration}:{}},references_json:p.references,credits,max_attempts:p.maxAttempts}).select().single();if(je)throw je
 return {...data,maximumCredits:credits*p.maxAttempts,priceKnown:model.prices.some(v=>v.resolution===p.resolution)}
}
export async function startGeneration(jobId:string,confirmedMaximumCredits:number){
 const {userId}=await requireUser(),db=adminClient();const {data:j,error}=await db.from('production_jobs').select('*').eq('id',z.uuid().parse(jobId)).eq('user_id',userId).single();if(error)throw error
 if(confirmedMaximumCredits!==j.credits*j.max_attempts)throw new Error('cost_confirmation_mismatch')
 if(j.status!=='quoted')return j
 const {data:reserved,error:re}=await db.rpc('reserve_job',{p_job:j.id,p_user:userId,p_attempt:1});if(re)throw re
 try{const run=await start(produceMedia,[j.id]);await db.from('production_jobs').update({workflow_id:run.runId}).eq('id',j.id);return {...reserved,workflow_id:run.runId}}
 catch{await db.from('production_jobs').update({error:'dispatch_failed'}).eq('id',j.id);throw new Error('dispatch_failed')}
}

export async function quoteCharacterViews(input:{projectId:string;assetId:string;model:string;resolution:string;aspectRatio:string;references?:string[];maxAttempts?:number;viewId?:string}){
 const p=z.object({projectId:z.uuid(),assetId:z.uuid(),model:z.string(),resolution:z.string(),aspectRatio:z.string(),references:z.array(z.string()).default([]),maxAttempts:z.number().int().min(1).max(3).default(3),viewId:z.uuid().optional()}).strict().parse(input)
 const {supabase}=await requireUser(),{data:a,error}=await supabase.from('assets').select('*,asset_views(*)').eq('id',p.assetId).eq('kind','character').is('deleted_at',null).single();if(error)throw error
 const views=a.asset_views.filter(v=>['front','side','back','full body','face close-up'].includes(v.view)&&!v.deleted_at)
 if(views.length!==5)throw new Error('character_needs_5_views')
 // A view without a stage 6 prompt gets a standard one, and every view that already has an image goes along as reference so the figure stays the same person.
 const who=(a.prompt||a.description||a.name).trim(),line:Record<string,string>={front:'Front view, full figure, standing, facing the camera.',side:'Side view in profile, full figure, standing.',back:'Back view, full figure, standing, seen from behind.','full body':'Full body, three-quarter view, standing, relaxed natural pose.','face close-up':'Close-up of the face, head and shoulders, facing the camera.'}
 // The front view is the figure's original. It alone goes along as reference, so a weak generated view never shapes the next one. Only when the front itself is redone do the other views stand in.
 const front=views.find(v=>v.view==='front'&&v.image&&v.id!==p.viewId)
 const refs=p.references.length?p.references:front?[front.image as string]:a.asset_views.filter(v=>v.image&&!v.deleted_at&&v.id!==p.viewId).map(v=>v.image as string).slice(0,4)
 const {data:busy,error:be}=await supabase.from('production_jobs').select('asset_view_id').in('asset_view_id',views.map(v=>v.id)).in('status',['queued','running','submitting','executing','polling','checking','retry_ready','uncertain']);if(be)throw be
 const todo=views.filter(v=>(p.viewId?v.id===p.viewId:!v.image)&&!busy.some(b=>b.asset_view_id===v.id));if(!todo.length)throw new Error('all_views_present_or_running')
 const quotes=[];for(const v of todo)quotes.push(await quoteGeneration({projectId:p.projectId,assetViewId:v.id,model:p.model,prompt:v.prompt.trim()||`Character reference sheet image of the same person as in the reference images: ${who}. ${line[v.view]} Same face, hair, age, body build and weight, clothing worn the same way, and proportions as in the reference. Only this one person, no location, no scenery, no furniture. Neutral plain light grey studio background, soft even light, no text.`,resolution:p.resolution,aspectRatio:p.aspectRatio,references:refs,maxAttempts:p.viewId?1:p.maxAttempts}))
 return {quotes,maximumCredits:quotes.reduce((s,q)=>s+q.maximumCredits,0)}
}

/** A job whose submit answer could not be read: take the task id Buzzy returned for exactly this request and continue with fetching the result. Starts nothing new at Buzzy. */
export async function recoverJob(jobId:string){
 const {userId}=await requireUser(),db=adminClient();const {data:j,error}=await db.from('production_jobs').select('*').eq('id',z.uuid().parse(jobId)).eq('user_id',userId).single();if(error)throw error
 if(j.status!=='needs_juan'||j.error!=='submission_uncertain_do_not_retry')throw new Error('not_recoverable')
 const {data:calls,error:ce}=await db.from('buzzy_relay_calls').select('expected_input,response,created_at').eq('user_id',userId).eq('status','complete').in('tool',['generate_image','generate_video']).gte('created_at',j.created_at).order('created_at');if(ce)throw ce
 const {data:taken,error:te}=await db.from('production_jobs').select('buzzy_task_id').eq('user_id',userId).not('buzzy_task_id','is',null);if(te)throw te
 const used=new Set(taken.map(t=>t.buzzy_task_id))
 for(const c of calls){
  const input=c.expected_input as {prompt?:string;model?:string};if(input.prompt!==j.prompt||input.model!==j.model)continue
  const m=/task_id:\s*([A-Za-z0-9_-]+)/.exec(JSON.stringify(c.response));if(!m||used.has(m[1]))continue
  const {data:claimed,error:ue}=await db.from('production_jobs').update({status:'polling',buzzy_task_id:m[1],error:null}).eq('id',j.id).eq('status','needs_juan').select('id').maybeSingle();if(ue)throw ue
  if(claimed){const run=await start(produceMedia,[j.id]);await db.from('production_jobs').update({workflow_id:run.runId}).eq('id',j.id)}
  return {recovered:true}
 }
 throw new Error('no_matching_buzzy_task')
}
