import {z} from 'zod'
export const modelSpec=z.object({id:z.string(),name:z.string(),kind:z.enum(['image','clip','voice']),provider:z.string().default(''),maxAudios:z.number().int().nonnegative().default(0),maxVideos:z.number().int().nonnegative().default(0),maxRefs:z.number().int().nonnegative(),maxPrompt:z.number().int().positive(),resolutions:z.array(z.string()),aspectRatios:z.array(z.string()),minDuration:z.number().nonnegative().optional(),maxDuration:z.number().positive().optional(),durations:z.array(z.number().positive()).optional(),prices:z.array(z.object({resolution:z.string(),credits:z.number().nonnegative(),per:z.enum(['generation','second'])}))})
export type ModelSpec=z.infer<typeof modelSpec>
export const generationInput=z.object({projectId:z.uuid(),shotId:z.uuid().optional(),assetViewId:z.uuid().optional(),blockId:z.uuid().optional(),orderId:z.uuid().optional(),orderPicture:z.string().max(200).optional(),model:z.string().min(1),prompt:z.string().min(1),resolution:z.string(),aspectRatio:z.string(),duration:z.number().positive().optional(),audio:z.array(z.string()).max(30).default([]),references:z.array(z.string()).max(16).default([]),maxAttempts:z.number().int().min(1).max(3).default(1)}).strict().refine(x=>[x.shotId,x.assetViewId,x.blockId,x.orderId].filter(Boolean).length===1)
export function estimate(model:ModelSpec,input:z.infer<typeof generationInput>){
 if((input.audio??[]).length>model.maxAudios||((input.audio??[]).length>0&&model.kind!=='clip'))throw new Error('model_takes_no_audio')
 if(input.prompt.length>model.maxPrompt||input.references.length>model.maxRefs||!model.resolutions.includes(input.resolution)||!model.aspectRatios.includes(input.aspectRatio))throw new Error('unsupported_parameters')
 if(model.kind==='clip'){
  const d=input.duration;if(!d||model.minDuration===undefined||model.maxDuration===undefined||d<model.minDuration||d>model.maxDuration||model.durations&&!model.durations.includes(d))throw new Error('unsupported_duration')
  if(input.maxAttempts!==1)throw new Error('clips_never_auto_retry')
 }else if(input.duration!==undefined)throw new Error('image_duration')
 // No price on file: the job still runs. Buzzy bills its own rate; the platform shows the cost as unknown.
 const p=model.prices.find(p=>p.resolution===input.resolution);if(!p)return 0
 return Math.ceil(p.credits*(p.per==='second'?input.duration??1:1)*10000)/10000
}
export interface BuzzyProvider{call(tool:'list_model'|'upload_file'|'generate_image'|'generate_video'|'get_task'|'list_voices'|'generate_audio',input:Record<string,unknown>):Promise<unknown>}

export const taskSchema=z.object({task_id:z.string().min(1),status:z.enum(['pending','running','completed','failed']),url:z.string().url().optional(),content_type:z.enum(['image/png','image/jpeg','image/webp','video/mp4','video/quicktime','video/webm','audio/mpeg','audio/wav','audio/mp4']).optional(),credits:z.number().nonnegative().optional()})
// Real Buzzy get_task answer (recorded 2026-11-29): {task_id,state:'TASK_STATE_*',resources:[{url,type,status}],failed_reasons,node_id}. The older flat shape stays accepted for the test fixtures.
const mime:Record<string,z.infer<typeof taskSchema>['content_type']>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4'}
export function normalizeTask(raw:unknown){
 const live=z.object({task_id:z.string().min(1),state:z.string(),credits:z.number().nonnegative().optional(),resources:z.array(z.object({url:z.string().optional(),type:z.string().optional(),media_type:z.string().optional(),status:z.string().optional()})).default([])}).safeParse(raw)
 if(!live.success)return taskSchema.parse(raw)
 const {task_id,state,resources}=live.data
 if(state==='TASK_STATE_PENDING')return taskSchema.parse({task_id,status:'pending'})
 if(state==='TASK_STATE_RUNNING')return taskSchema.parse({task_id,status:'running'})
 if(state!=='TASK_STATE_SUCCEEDED')return taskSchema.parse({task_id,status:'failed'})
 const r=resources.find(r=>r.url&&(r.type==='image'||r.type==='video'||r.type==='audio'||r.media_type==='audio'));if(!r?.url)return taskSchema.parse({task_id,status:'failed'})
 const ext=new URL(r.url).pathname.split('.').pop()?.toLowerCase()??''
 return taskSchema.parse({task_id,status:'completed',url:r.url,credits:live.data.credits,content_type:mime[ext]??(r.type==='image'?'image/png':r.type==='audio'||r.media_type==='audio'?'audio/mpeg':'video/mp4')})
}
