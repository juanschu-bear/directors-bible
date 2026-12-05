import {z} from 'zod'
import {modelSpec} from './contracts'

const liveModel=z.object({id:z.string().min(1),name:z.string(),output_modalities:z.array(z.string()),provider:z.string().default(''),modes:z.array(z.string()).default([]),max_audios:z.number().default(0),max_videos:z.number().default(0),max_images:z.number().int().nonnegative(),max_text_length:z.number().int().positive(),resolutions:z.array(z.string()),aspect_ratios:z.array(z.string()),min_duration:z.number().nonnegative(),max_duration:z.number().nonnegative(),durations:z.array(z.number().positive())})
/** Recorded list_model response contains limits but no prices. Never fabricate a rate. */
export function normalizeCatalog(raw:unknown){
 return z.object({models:z.array(liveModel).min(1)}).parse(raw).models.flatMap(m=>{
  const kind=m.output_modalities.includes('image')?'image':m.output_modalities.includes('video')?'clip':m.output_modalities.includes('audio')&&m.modes.includes('text_to_speech')?'voice':null
  if(!kind||(kind!=='voice'&&(!m.resolutions.length||!m.aspect_ratios.length)))return []
  return [modelSpec.parse({id:m.id,name:m.name,kind,provider:m.provider,maxAudios:m.max_audios,maxVideos:m.max_videos,maxRefs:m.max_images,maxPrompt:Math.min(8192,m.max_text_length),resolutions:m.resolutions,aspectRatios:m.aspect_ratios,...(kind==='clip'&&m.max_duration>0?{minDuration:m.min_duration,maxDuration:m.max_duration,...(m.durations.length?{durations:m.durations}:{})}:{}),prices:[]})]
 })
}
