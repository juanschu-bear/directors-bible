import {z} from 'zod'
export const modelSpec=z.object({id:z.string(),name:z.string(),kind:z.enum(['image','clip']),maxRefs:z.number().int().nonnegative(),maxPrompt:z.number().int().positive(),resolutions:z.array(z.string()).min(1),aspectRatios:z.array(z.string()).min(1),minDuration:z.number().nonnegative().optional(),maxDuration:z.number().positive().optional(),durations:z.array(z.number().positive()).optional(),prices:z.array(z.object({resolution:z.string(),credits:z.number().nonnegative(),per:z.enum(['generation','second'])}))})
export type ModelSpec=z.infer<typeof modelSpec>
export const generationInput=z.object({projectId:z.uuid(),shotId:z.uuid().optional(),assetViewId:z.uuid().optional(),blockId:z.uuid().optional(),model:z.string().min(1),prompt:z.string().min(1),resolution:z.string(),aspectRatio:z.string(),duration:z.number().positive().optional(),references:z.array(z.string()).max(16).default([]),maxAttempts:z.number().int().min(1).max(3).default(1)}).strict().refine(x=>[x.shotId,x.assetViewId,x.blockId].filter(Boolean).length===1)
export function estimate(model:ModelSpec,input:z.infer<typeof generationInput>){
 if(input.prompt.length>model.maxPrompt||input.references.length>model.maxRefs||!model.resolutions.includes(input.resolution)||!model.aspectRatios.includes(input.aspectRatio))throw new Error('unsupported_parameters')
 if(model.kind==='clip'){
  const d=input.duration;if(!d||model.minDuration===undefined||model.maxDuration===undefined||d<model.minDuration||d>model.maxDuration||model.durations&&!model.durations.includes(d))throw new Error('unsupported_duration')
  if(input.maxAttempts!==1)throw new Error('clips_never_auto_retry')
 }else if(input.duration!==undefined)throw new Error('image_duration')
 // No price on file: the job still runs. Buzzy bills its own rate; the platform shows the cost as unknown.
 const p=model.prices.find(p=>p.resolution===input.resolution);if(!p)return 0
 return Math.ceil(p.credits*(p.per==='second'?input.duration??1:1)*10000)/10000
}
export interface BuzzyProvider{call(tool:'list_model'|'upload_file'|'generate_image'|'generate_video'|'get_task',input:Record<string,unknown>):Promise<unknown>}
