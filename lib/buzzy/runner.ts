import 'server-only'
import {z} from 'zod'
import sharp from 'sharp'
import {adminClient} from '../supabase/admin'
import {BuzzyConnector} from './connector'
import type {BuzzyProvider} from './contracts'
import {runSupervisor} from '../supervisor/runner'
import {runMediaScript} from '../media-compute'
import {normalizeTask} from './contracts'
async function job(id:string){const db=adminClient(),{data,error}=await db.from('production_jobs').select('*').eq('id',id).single();if(error)throw error;return data}
export async function submitJob(id:string,provider?:BuzzyProvider,accountProvider?:import('../elevenlabs/client').ElevenClient){
 const db=adminClient(),j=await job(id);if(j.status!=='queued')return j.status
 // A durable step may be delivered again after a crash. Claim before any external spend.
 const {data:claimed,error}=await db.from('production_jobs').update({status:'submitting'}).eq('id',id).eq('status','queued').select('id').maybeSingle();if(error)throw error;if(!claimed)return 'submitting'
 if(j.kind==='narration'){const {data:n}=await db.from('narration_lines').select('text').eq('id',j.narration_line_id!).eq('user_id',j.user_id).maybeSingle();if(!n||n.text!==j.prompt){await db.from('production_jobs').update({status:'needs_juan',error:'narration_changed'}).eq('id',id);return 'needs_juan'}}
 if((j.kind==='voice'||j.kind==='narration')&&j.voice_source==='account')return (await import('../elevenlabs/runner')).submitAccountVoice(j,accountProvider)
 const api=provider??new BuzzyConnector(j.user_id)
 try{
  const refs=[]
  for(const path of z.array(z.string()).parse(j.references_json)){
   const {data,error}=await db.storage.from('production-media').createSignedUrl(path,900);if(error)throw error
   refs.push(data.signedUrl)
  }
  const audio=[];for(const path of z.array(z.string()).parse(j.audio_paths)){const signed=await db.storage.from('production-media').createSignedUrl(path,1800);if(signed.error)throw signed.error;audio.push(signed.data.signedUrl)}
  const response=z.object({task_id:z.string().min(1)}).parse(await api.call((j.kind==='voice'||j.kind==='narration')?'generate_audio':j.kind==='image'?'generate_image':'generate_video',{model:j.model,prompt:j.prompt,...j.parameters as object,...((j.kind==='voice'||j.kind==='narration')?{}:{image_urls:refs,...(audio.length?{audio_urls:audio}:{})})}))
  const {error}=await db.from('production_jobs').update({status:'polling',buzzy_task_id:response.task_id}).eq('id',id);if(error)throw error
  return 'polling'
 }catch(e){console.error('buzzy_submit_failed',id,e instanceof Error?e.message:e);await db.from('production_jobs').update({status:'needs_juan',error:'submission_uncertain_do_not_retry'}).eq('id',id);return 'needs_juan'}
}
export async function pollJob(id:string,provider?:BuzzyProvider){
 const db=adminClient(),j=await job(id);if(j.status!=='polling')return {done:true}
 const result=normalizeTask(await (provider??new BuzzyConnector(j.user_id)).call('get_task',{task_id:j.buzzy_task_id}))
 if(result.task_id!==j.buzzy_task_id)throw new Error('task_mismatch')
 if(result.status==='failed'){await db.from('production_jobs').update({status:'needs_juan',error:'buzzy_task_failed'}).eq('id',id);return {done:true}}
 if(result.status!=='completed')return {done:false}
 if(!result.url||!result.content_type)throw new Error('missing_output')
 const url=new URL(result.url),hosts=(process.env.BUZZY_MEDIA_HOSTS??'buzzy.now').split(',').map(s=>s.trim())
 if(url.protocol!=='https:'||url.username||url.password||url.port||!hosts.some(h=>url.hostname===h||url.hostname.endsWith('.'+h)))throw new Error('unverified_media_host')
 if(!result.content_type.startsWith((j.kind==='voice'||j.kind==='narration')?'audio/':j.kind==='image'?'image/':'video/'))throw new Error('unexpected_media_type')
 const existing=await db.from('tries').select('id').eq('job_id',id).eq('job_attempt',j.attempt).maybeSingle()
 let tryId=existing.data?.id
 if(!tryId){
  const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','video/mp4':'mp4','video/quicktime':'mov','video/webm':'webm','audio/mpeg':'mp3','audio/wav':'wav','audio/mp4':'m4a'}[result.content_type],path=`${j.user_id}/job-${id}-${j.attempt}.${ext}`;let thumbnail:string|undefined
  if(j.kind==='image'){
   const r=await fetch(url,{redirect:'error'});if(!r.ok)throw new Error('download_failed')
   const reader=r.body!.getReader(),parts:Uint8Array[]=[];let size=0
   while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>30*1024*1024){await reader.cancel();throw new Error('image_too_large')}parts.push(value)}
   const bytes=Buffer.concat(parts),small=await sharp(bytes,{limitInputPixels:100_000_000}).resize(512,512,{fit:'inside',withoutEnlargement:true}).webp().toBuffer()
   const saved=await db.storage.from('production-media').upload(path,bytes,{contentType:result.content_type,upsert:true});if(saved.error)throw saved.error
   thumbnail=`${j.user_id}/job-${id}-${j.attempt}-thumb.webp`;const thumb=await db.storage.from('production-media').upload(thumbnail,small,{contentType:'image/webp',upsert:true});if(thumb.error)throw thumb.error
  }else{
   const signed=await db.storage.from('production-media').createSignedUploadUrl(path,{upsert:true});if(signed.error)throw signed.error
   await runMediaScript(String.raw`const fs=require('node:fs');const {pipeline}=require('node:stream/promises');const {Transform}=require('node:stream');(async()=>{const p=JSON.parse(fs.readFileSync('input.json'));const r=await fetch(p.url,{redirect:'error'});if(!r.ok)throw Error();let size=0;await pipeline(r.body,new Transform({transform(c,e,cb){size+=c.length;cb(size>500*1024*1024?Error('too_large'):null,c)}}),fs.createWriteStream('clip'));const u=await fetch(p.upload,{method:'PUT',headers:{'Content-Type':p.mime},body:fs.createReadStream('clip'),duplex:'half'});if(!u.ok)throw Error();fs.writeFileSync('result.json',JSON.stringify({size}));})().catch(()=>process.exit(1));`,{url:result.url,upload:signed.data.signedUrl,mime:result.content_type})
  }
  let assetId:string|undefined;if(j.asset_view_id){const {data,error}=await db.from('asset_views').select('asset_id').eq('id',j.asset_view_id).eq('user_id',j.user_id).single();if(error)throw error;assetId=data.asset_id}
  const {data:t,error}=await db.from('tries').insert({user_id:j.user_id,shot_id:j.shot_id,narration_line_id:j.narration_line_id,asset_id:assetId,asset_view_id:j.asset_view_id,block_id:j.block_id,order_id:j.order_id??null,kind:j.kind==='image'?'still':(j.kind==='voice'||j.kind==='narration')?j.kind:'clip',file_path:path,thumbnail_path:thumbnail,source:'buzzy',prompt_used:j.prompt,credits_used:result.credits??j.credits,actual_credits:result.credits??null,decision:'pending',job_id:id,job_attempt:j.attempt}).select().single();if(error)throw error;tryId=t.id
  if(j.asset_view_id)await db.from('asset_views').update({image:path}).eq('id',j.asset_view_id).eq('user_id',j.user_id)
 }
 await db.from('credit_ledger').update({status:'spent',amount:result.credits??j.credits}).eq('job_id',id).eq('attempt',j.attempt)
 await db.from('production_jobs').update({status:(j.kind==='voice'||j.kind==='narration')?'complete':'checking'}).eq('id',id)
 return {done:true,tryId}
}
export async function checkJob(id:string){
 const db=adminClient(),j=await job(id);if(j.status!=='checking')return false
 const {data:t,error}=await db.from('tries').select('*').eq('job_id',id).eq('job_attempt',j.attempt).single();if(error)throw error
 let {data:r}=await db.from('supervisor_runs').select('*').eq('try_id',t.id).order('created_at',{ascending:false}).limit(1).maybeSingle()
 if(!r){const created=await db.from('supervisor_runs').insert({user_id:j.user_id,try_id:t.id}).select().single();if(created.error)throw created.error;r=created.data}
 const verdict=await runSupervisor(r.id) as {verdict:string;promptFix:string;checks?:{result:string}[]}
 // A paid new attempt only for something the supervisor actually saw wrong. "Not recognisable" alone goes to Juan instead of costing credits.
 if(verdict.verdict==='fix'&&j.kind==='image'&&j.attempt<j.max_attempts&&verdict.checks?.some(c=>c.result==='fail')){
  await db.from('production_jobs').update({status:'retry_ready',prompt:j.prompt+'\n'+verdict.promptFix}).eq('id',id)
  const reserved=await db.rpc('reserve_job',{p_job:id,p_user:j.user_id,p_attempt:j.attempt+1});if(reserved.error){await db.from('production_jobs').update({status:'needs_juan',error:'retry_budget_blocked'}).eq('id',id);return false}return true
 }
 // A still that passes every rule is approved on the spot, so Juan only looks at the exceptions. He can reopen or replace it at any time. Clips are never approved automatically.
 if(verdict.verdict==='pass'&&j.kind==='image'&&j.shot_id){
  await db.from('tries').update({decision:'pending'}).eq('shot_id',j.shot_id).eq('kind','still').eq('decision','approved').neq('id',t.id)
  await db.from('tries').update({decision:'approved'}).eq('id',t.id)
  await db.from('shots').update({stillStatus:'frei',clipStatus:'prompt',needs_recheck:false}).eq('id',j.shot_id).eq('user_id',j.user_id)
 }
 await db.from('production_jobs').update({status:verdict.verdict==='pass'?'complete':'needs_juan'}).eq('id',id);return false
}
export async function failJob(id:string){await adminClient().from('production_jobs').update({status:'needs_juan',error:'runner_failed_reservation_retained'}).eq('id',id).neq('status','complete')}
