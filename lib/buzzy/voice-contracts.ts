import {z} from 'zod'
const entry=z.object({voice_id:z.string().min(1),name:z.string(),preview_url:z.url().nullable().optional(),description:z.string().nullable().optional(),labels:z.record(z.string(),z.unknown()).optional()})
export function normalizeVoices(raw:unknown){
 const rows=Array.isArray(raw)?z.array(entry).parse(raw):z.union([z.object({voice_list:z.array(entry)}).transform(v=>v.voice_list),z.object({voices:z.array(entry)}).transform(v=>v.voices)]).parse(raw)
 return rows.map(v=>({voiceId:v.voice_id,name:v.name,previewUrl:v.preview_url??null,description:(v.description??'').trim(),labels:v.labels??{}}))
}
export function voiceText(text:string){return text.replace(/^\s*Optional closing voiceover:\s*/i,'').replace(/^[\s"“”‘’']+|[\s"“”‘’']+$/g,'')}
