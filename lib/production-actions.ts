'use server'
import {z} from 'zod'
import {start} from 'workflow/api'
import {requireUser} from './auth'
import {adminClient} from './supabase/admin'
import {filmSettings,getProjectId} from './projects'
import {generationInput,modelSpec,estimate} from './buzzy/contracts'
import {shotsWithoutAction} from './video-plan'
import {produceMedia} from '../workflows/production'
import {listPrices} from './prices'
import {FIGURE_LINE} from './blocks'
import {worldPrompt} from './world-prompt'
import {syncModels as sync} from './production'
export async function syncModelCatalog(){return sync()}
export async function setMonthlyCreditLimit(projectId:string,limit:number){const {supabase}=await requireUser();const {data,error}=await supabase.from('projects').update({monthly_credit_limit:z.number().nonnegative().max(1000000).parse(limit)}).eq('id',z.uuid().parse(projectId)).select().single();if(error)throw error;return data}
export async function quoteGeneration(input:z.input<typeof generationInput>){
 const p=generationInput.parse(input),{supabase,userId}=await requireUser(),projectId=await getProjectId(p.projectId)
 if((p.blockId||p.shotId) && p.aspectRatio!==(await filmSettings(projectId)).aspect_ratio)throw Error('unsupported_parameters')
 const read=async()=>{const {data,error}=await supabase.from('model_catalog').select('*').eq('id',p.model).single();if(error)throw error;return data}
 let m=await read()
 // A model list older than a day is loaded again here (it costs nothing), instead of sending the film maker to another page to press a button first.
 if(Date.now()-new Date(m.synced_at).getTime()>86400000){try{await sync()}catch{throw new Error('model_catalog_stale')}m=await read();if(Date.now()-new Date(m.synced_at).getTime()>86400000)throw new Error('model_catalog_stale')}
 const model=modelSpec.parse({...m.spec as object,prices:(await listPrices()).filter(v=>v.model===p.model)});if(model.kind==='voice')throw Error('use_quote_voice_line');
 if(p.blockId&&model.kind==='clip'){const {data:b,error:be}=await supabase.from('video_blocks').select('shot_from,shot_to,resolution').eq('id',p.blockId).eq('project_id',projectId).single();if(be)throw be;if(b.resolution)p.resolution=b.resolution;const {data:ss,error:se}=await supabase.from('shots').select('id,no,vo,action,tries(kind,decision,file_path)').eq('project_id',projectId).is('archived_at',null).gte('no',b.shot_from).lte('no',b.shot_to).order('no');if(se)throw se;if(shotsWithoutAction(ss).length)throw Error('action_missing');const speaking=ss.filter(s=>s.vo&&s.no!==31);if(speaking.length&&!model.maxAudios)throw Error('model_takes_no_audio');p.audio=speaking.map(s=>{const t=s.tries.find(t=>t.kind==='voice'&&t.decision==='approved');if(!t)throw Error('approved_voice_missing');return t.file_path})}
 if(input.maxAttempts===undefined)p.maxAttempts=model.kind==='image'?3:1;const credits=estimate(model,p)
 if(p.shotId){const {error}=await supabase.from('shots').select('id').eq('id',p.shotId).eq('project_id',projectId).is('archived_at',null).single();if(error)throw error}
 if(p.blockId){const {error}=await supabase.from('video_blocks').select('id').eq('id',p.blockId).eq('project_id',projectId).single();if(error)throw error;if(model.kind!=='clip')throw new Error('block_requires_clip')}
 // A picture for a video of an order: the order must be the user's own and in this project, and only a clip can be made for it.
 if(p.orderId){const {error}=await (supabase as unknown as import('@supabase/supabase-js').SupabaseClient).from('orders').select('id').eq('id',p.orderId).eq('project_id',projectId).single();if(error)throw error;if(model.kind!=='clip')throw new Error('order_requires_clip')}
 if(p.assetViewId){const {data:v,error}=await supabase.from('asset_views').select('asset_id').eq('id',p.assetViewId).is('deleted_at',null).single();if(error)throw error;const {error:le}=await supabase.from('project_assets').select('asset_id').eq('asset_id',v.asset_id).eq('project_id',projectId).single();if(le)throw le;if(model.kind!=='image')throw new Error('view_requires_image')}
 for(const path of [...p.references,...p.audio]){if(!path.startsWith(userId+'/'))throw new Error('foreign_reference');const {error}=await supabase.storage.from('production-media').info(path);if(error)throw error}
 const {data,error:je}=await adminClient().from('production_jobs').insert({user_id:userId,project_id:projectId,kind:model.kind,shot_id:p.shotId,asset_view_id:p.assetViewId,block_id:p.blockId,order_id:p.orderId,order_picture:p.orderPicture,model:p.model,prompt:p.prompt,parameters:{resolution:p.resolution,aspect_ratio:p.aspectRatio,...p.duration?{duration:p.duration}:{}},references_json:p.references,audio_paths:p.audio,credits,max_attempts:p.maxAttempts}).select().single();if(je)throw je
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

/**
 * Everything in the world that still has no image, in 1 quote: places and props get their image from the description the writing steps left
 * (or the film maker typed), figures their 5 views. With assetId only that element, with viewId only that image again.
 * Nothing starts here; the sum is shown first and each job starts after the confirmation.
 */
export async function quoteWorldImages(input:{projectId:string;model:string;resolution:string;ratios:{character:string;location:string;prop:string};assetId?:string;viewId?:string}){
 const ratio=z.string().min(1),p=z.object({projectId:z.uuid(),model:z.string(),resolution:z.string(),ratios:z.object({character:ratio,location:ratio,prop:ratio}),assetId:z.uuid().optional(),viewId:z.uuid().optional()}).strict().parse(input)
 const {supabase}=await requireUser(),projectId=await getProjectId(p.projectId)
 const {data:links,error:le}=await supabase.from('project_assets').select('asset_id').eq('project_id',projectId);if(le)throw le
 const ids=links.map(l=>l.asset_id).filter(id=>!p.assetId||id===p.assetId);if(!ids.length)return {quotes:[],maximumCredits:0}
 const {data:assets,error}=await supabase.from('assets').select('*,asset_views(*)').in('id',ids).is('deleted_at',null).order('created_at');if(error)throw error
 const {data:busy,error:be}=await supabase.from('production_jobs').select('asset_view_id').eq('project_id',projectId).not('asset_view_id','is',null).in('status',['queued','running','submitting','executing','polling','checking','retry_ready','uncertain']);if(be)throw be
 const running=new Set(busy.map(b=>b.asset_view_id))
 const quotes=[]
 for(const a of assets){
  if(a.kind==='character'){
   // A figure someone gave fewer than 5 views, or whose views are all there, is simply not part of the sum.
   try{quotes.push(...(await quoteCharacterViews({projectId,assetId:a.id,model:p.model,resolution:p.resolution,aspectRatio:p.ratios.character,...p.viewId?{viewId:p.viewId}:{}})).quotes)}
   catch(e){if(!(e instanceof Error&&['character_needs_5_views','all_views_present_or_running'].includes(e.message)))throw e}
   continue
  }
  const what=(a.prompt||a.description||'').trim();if(!what)continue
  // A place or prop the writing steps created without an image slot gets its 1 slot here.
  if(!a.asset_views.some(v=>!v.deleted_at)){const {data:v,error:ve}=await supabase.from('asset_views').upsert({asset_id:a.id,user_id:a.user_id,view:'main',deleted_at:null},{onConflict:'asset_id,view'}).select('*').single();if(ve)throw ve;a.asset_views=[v]}
  const todo=a.asset_views.filter(v=>!v.deleted_at&&(p.viewId?v.id===p.viewId:!v.image)&&!running.has(v.id))
  for(const v of todo)quotes.push(await quoteGeneration({projectId,assetViewId:v.id,model:p.model,prompt:worldPrompt(a.kind as 'location'|'prop',a.name,v.prompt.trim()||what),resolution:p.resolution,aspectRatio:p.ratios[a.kind as 'location'|'prop'],references:[],maxAttempts:p.viewId?1:3}))
 }
 return {quotes,maximumCredits:quotes.reduce((s,q)=>s+q.maximumCredits,0)}
}

/** A job whose submit answer could not be read: take the task id Buzzy returned for exactly this request and continue with fetching the result. Starts nothing new at Buzzy. */
export async function settleJob(jobId:string){const {userId}=await requireUser();const {error}=await adminClient().from('production_jobs').update({settled_at:new Date().toISOString()}).eq('id',z.uuid().parse(jobId)).eq('user_id',userId).eq('status','needs_juan').is('settled_at',null);if(error)throw error}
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

/** One click for the whole film: a quote per shot that still has no approved image and no running job. Shots whose plan says "no generation needed" take their reference image as the still instead. */
export async function quoteAllShots(input:{projectId:string;model:string;resolution:string;aspectRatio:string;maxRefs:number}){
 const p=z.object({projectId:z.uuid(),model:z.string(),resolution:z.string(),aspectRatio:z.string(),maxRefs:z.number().int().min(0).max(16)}).strict().parse(input)
 const {supabase,userId}=await requireUser(),projectId=await getProjectId(p.projectId)
 const {data:shots,error}=await supabase.from('shots').select('id,no,prompt,stillStatus').eq('project_id',projectId).is('archived_at',null).order('no');if(error)throw error
 const ids=shots.map(s=>s.id)
 const {data:busy,error:be}=await supabase.from('production_jobs').select('shot_id').in('shot_id',ids).in('status',['queued','running','submitting','executing','polling','checking','retry_ready','uncertain']);if(be)throw be
 const {data:refs,error:re}=await supabase.from('shot_references').select('shot_id,position,asset_views(id,image,deleted_at,assets(kind,deleted_at))').in('shot_id',ids).order('position');if(re)throw re
 // A removed figure counts as having no image: its old picture must not be sent again.
 for(const r of refs)if(r.asset_views&&(r.asset_views.deleted_at||r.asset_views.assets?.deleted_at))r.asset_views.image=null
 const quotes=[],skipped:{no:number;reason:string}[]=[];let bound=0
 for(const s of shots){
  if(s.stillStatus==='frei'||busy.some(b=>b.shot_id===s.id))continue
  const all=refs.filter(r=>r.shot_id===s.id),mine=all.filter(r=>r.asset_views?.image)
  // A shot with a reference that has no image yet would be generated blind. It waits until the image is in the World.
  // A missing figure blocks the shot: without it the person would be invented. A missing place that the plan marks as still to be created does not block, the shot's own prompt describes it.
  if(all.some(r=>!r.asset_views?.image&&r.asset_views?.assets?.kind==='character')){skipped.push({no:s.no,reason:'reference_image_missing'});continue}
  if(/^no generation needed/i.test(s.prompt.trim())){
   const view=mine[0]?.asset_views;if(!view?.image){skipped.push({no:s.no,reason:'reference_image_missing'});continue}
   const {data:src}=await supabase.from('tries').select('id').eq('asset_view_id',view.id).eq('file_path',view.image).order('created_at',{ascending:false}).limit(1).maybeSingle()
   if(!src){skipped.push({no:s.no,reason:'reference_image_missing'});continue}
   const {data:has}=await supabase.from('tries').select('id').eq('shot_id',s.id).eq('kind','still').eq('file_path',view.image).limit(1).maybeSingle()
   if(!has){const {bindImageToShot}=await import('./bind-image-actions');await bindImageToShot(s.id,src.id);bound++}
   continue
  }
  try{quotes.push({no:s.no,...await quoteGeneration({projectId,shotId:s.id,model:p.model,prompt:mine.some(r=>r.asset_views?.assets?.kind==='character')?s.prompt+'\n'+FIGURE_LINE:s.prompt,resolution:p.resolution,aspectRatio:p.aspectRatio,references:mine.map(r=>r.asset_views!.image as string).filter(x=>x.startsWith(userId+'/')).slice(0,p.maxRefs),maxAttempts:3})})}
  catch(e){skipped.push({no:s.no,reason:e instanceof Error?e.message.slice(0,60):'quote_failed'})}
 }
 return {quotes,skipped,bound,maximumCredits:quotes.reduce((n,q)=>n+q.maximumCredits,0)}
}

/** Sets up every block that has no approved clip yet with one model and quality, attaches the approved stills of its shots and quotes it. Nothing starts here: starting needs the explicit confirmation. */
export async function quoteAllBlocks(input:{projectId:string;model:string;quality:'draft'|'final';resolution:string;aspectRatio:string;maxRefs:number}){
 const p=z.object({projectId:z.uuid(),model:z.string(),quality:z.enum(['draft','final']),resolution:z.string(),aspectRatio:z.string(),maxRefs:z.number().int().min(0).max(16)}).strict().parse(input)
 const {supabase}=await requireUser(),projectId=await getProjectId(p.projectId)
 const {configureBlock}=await import('./video-actions')
 const {data:blocks,error}=await supabase.from('video_blocks').select('id,position,shot_from,shot_to,strategy,prompt_form,tries(kind,decision)').eq('project_id',projectId).is('archived_at',null).order('position');if(error)throw error
 const {data:busy,error:be}=await supabase.from('production_jobs').select('block_id').in('block_id',blocks.map(b=>b.id)).in('status',['queued','running','submitting','executing','polling','checking','retry_ready','uncertain']);if(be)throw be
 const {data:shots,error:se}=await supabase.from('shots').select('id,no').eq('project_id',projectId).is('archived_at',null).order('no');if(se)throw se
 const {data:stills,error:te}=await supabase.from('tries').select('shot_id,file_path').in('shot_id',shots.map(s=>s.id)).eq('kind','still').eq('decision','approved');if(te)throw te
 const quotes=[],skipped:{no:number;reason:string}[]=[]
 for(const [i,b] of blocks.entries()){
  const no=i+1
  if(b.tries.some(t=>t.kind==='clip'&&t.decision==='approved')||busy.some(x=>x.block_id===b.id))continue
  const mine=shots.filter(s=>s.no>=b.shot_from&&s.no<=b.shot_to)
  const paths=mine.map(s=>stills.find(t=>t.shot_id===s.id)?.file_path).filter((x):x is string=>!!x)
  // A shot without an approved still would be invented by the model, so its block waits.
  if(paths.length<mine.length){skipped.push({no,reason:'still_missing'});continue}
  try{
   const cfg=await configureBlock(b.id,{model:p.model,quality:p.quality,resolution:p.resolution,strategy:mine.length===1&&b.strategy==='single'?'single':'combined',promptForm:b.prompt_form==='timestamped'?'timestamped':'continuous'})
   quotes.push({no,...await quoteGeneration({projectId,blockId:b.id,model:p.model,prompt:cfg.prompt,resolution:p.resolution,aspectRatio:p.aspectRatio,duration:cfg.generation_duration??undefined,references:paths.slice(0,p.maxRefs),maxAttempts:1})})
  }catch(e){skipped.push({no,reason:e instanceof Error?e.message.slice(0,60):'quote_failed'})}
 }
 return {quotes,skipped,maximumCredits:quotes.reduce((n,q)=>n+q.maximumCredits,0)}
}
