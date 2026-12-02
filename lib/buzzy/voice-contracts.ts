import {z} from 'zod'
const entry=z.object({voice_id:z.string().min(1),name:z.string(),preview_url:z.url().nullable().optional(),description:z.string().nullable().optional(),labels:z.record(z.string(),z.unknown()).optional()})
export function normalizeVoices(raw:unknown){
 const rows=Array.isArray(raw)?z.array(entry).parse(raw):z.union([z.object({voice_list:z.array(entry)}).transform(v=>v.voice_list),z.object({voices:z.array(entry)}).transform(v=>v.voices)]).parse(raw)
 return rows.map(v=>({voiceId:v.voice_id,name:v.name,previewUrl:v.preview_url??null,description:(v.description??'').trim(),labels:v.labels??{}}))
}
/**
 * Only what is actually said. A line of the shot plan carries more than the words: who speaks ("EXTENDED EXPERT (V.O.):"),
 * and notes for the cut ("(voiceover, also shown as on-screen text in post)"). Sent to the voice as they are, they were spoken too.
 * The words are what stands in quotation marks; a line without any loses its speaker label and its trailing note.
 */
export function voiceText(text:string){
 const t=text.replace(/^\s*Optional closing voiceover:\s*/i,'')
 const quoted=[...t.matchAll(/«([^»]+)»|“([^”]+)”|"([^"]+)"/g)].map(m=>(m[1]??m[2]??m[3]).trim()).filter(Boolean)
 if(quoted.length)return quoted.join(' ')
 return t.replace(/^\s*[\p{Lu}0-9][\p{Lu}0-9 .'’-]{1,60}(?:\s*\([^)]*\))?\s*:\s*/u,'').replace(/\s*\([^)]*\)\s*$/,'').replace(/^[\s"“”‘’'«»]+|[\s"“”‘’'«»]+$/g,'')
}
