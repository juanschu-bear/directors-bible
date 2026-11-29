'use server'
import {z} from 'zod'
import {accountClient} from './elevenlabs/account'
import {normalizeVoices,voiceText} from './buzzy/voice-contracts'
import {requireUser} from './auth'
import {getProjectId} from './projects'
import {adminClient} from './supabase/admin'
import {BuzzyConnector} from './buzzy/connector'
import {modelSpec} from './buzzy/contracts'
import {listPrices} from './prices'
export async function listVoices(provider:string,source:'buzzy'|'account'='buzzy',search?:string){
 z.enum(['elevenlabs']).parse(provider)
 z.enum(['buzzy','account']).parse(source);const {userId}=await requireUser();if(source==='account')return (await accountClient(userId)).voices(search);const raw=await new BuzzyConnector(userId).call('list_voices',{provider})
 return normalizeVoices(raw)
}
export async function setAssetVoice(assetId:string,input:{provider:string;voiceId:string;name:string;previewUrl?:string|null;source?:'buzzy'|'account'}){
 const p=z.object({source:z.enum(['buzzy','account']).default('buzzy'),provider:z.literal('elevenlabs'),voiceId:z.string().min(1).max(256),name:z.string().min(1).max(256),previewUrl:z.url().refine(v=>new URL(v).protocol==='https:').nullable().optional()}).strict().parse(input)
 const {supabase}=await requireUser(),{data,error}=await supabase.from('assets').update({voice_source:p.source,voice_provider:p.provider,voice_id:p.voiceId,voice_name:p.name,voice_preview_url:p.previewUrl??null}).eq('id',z.uuid().parse(assetId)).eq('kind','character').is('deleted_at',null).select().single();if(error)throw error;return data
}
export async function setShotSpeaker(shotId:string,assetId:string){
 const {supabase}=await requireUser();const {data:a,error:ae}=await supabase.from('assets').select('id').eq('id',z.uuid().parse(assetId)).eq('kind','character').is('deleted_at',null).single();if(ae)throw ae
 const {data,error}=await supabase.from('shots').update({speaker_asset_id:a.id}).eq('id',z.uuid().parse(shotId)).select().single();if(error)throw error;return data
}
export async function quoteVoiceLine(input:{projectId:string;shotId:string;model:string}){
 const p=z.object({projectId:z.uuid(),shotId:z.uuid(),model:z.literal('eleven_v4')}).strict().parse(input)
 const {supabase,userId}=await requireUser(),projectId=await getProjectId(p.projectId)
 const {data:s,error}=await supabase.from('shots').select('*').eq('id',p.shotId).eq('project_id',projectId).is('archived_at',null).single();if(error)throw error
 if(!s.speaker_asset_id)throw Error('speaker_missing')
 const {data:a,error:ae}=await supabase.from('assets').select('*').eq('id',s.speaker_asset_id).is('deleted_at',null).single();if(ae)throw ae
 if(!a.voice_id||a.voice_provider!=='elevenlabs')throw Error('voice_missing')
 const prompt=voiceText(s.vo??'');if(!prompt)throw Error('line_missing')
 const {data:busy,error:be}=await supabase.from('production_jobs').select('id').eq('shot_id',s.id).eq('kind','voice').in('status',['queued','submitting','polling','checking']);if(be)throw be;if(busy.length)throw Error('voice_running')
 let credits=0,priceKnown=true
 if(a.voice_source==='account'){await accountClient(userId);if(prompt.length>100000)throw Error('voice_model_limits')}else{
 const {data:m,error:me}=await supabase.from('model_catalog').select('spec,synced_at').eq('id',p.model).single();if(me)throw me
 if(Date.now()-new Date(m.synced_at).getTime()>86400000)throw Error('model_catalog_stale')
 const model=modelSpec.parse(m.spec);if(model.kind!=='voice'||prompt.length>model.maxPrompt)throw Error('voice_model_limits');const rate=(await listPrices()).find(r=>r.model===p.model&&r.resolution==='voice'&&r.per==='generation');credits=rate?.credits??0;priceKnown=!!rate
 }
 const {data,error:je}=await adminClient().from('production_jobs').insert({user_id:userId,project_id:projectId,shot_id:s.id,kind:'voice',model:p.model,prompt,parameters:{provider:'elevenlabs',mode:'text_to_speech',voiceId:a.voice_id},credits,voice_source:a.voice_source,character_count:Array.from(prompt).length,max_attempts:1}).select().single();if(je)throw je
 return {...data,maximumCredits:credits,priceKnown}
}
export async function quoteAllVoiceLines(input:{projectId:string;model:string}){
 const {supabase}=await requireUser(),projectId=await getProjectId(input.projectId)
 const {data:shots,error}=await supabase.from('shots').select('id,no,vo,tries(kind,decision)').eq('project_id',projectId).is('archived_at',null).order('no');if(error)throw error
 const quotes=[],skipped=[]
 for(const s of shots){if(!s.vo||s.tries.some(t=>t.kind==='voice'&&t.decision==='approved'))continue;try{quotes.push({no:s.no,...await quoteVoiceLine({projectId,shotId:s.id,model:input.model})})}catch(e){skipped.push({no:s.no,reason:e instanceof Error?e.message:'quote_failed'})}}
 return {quotes,skipped,maximumCredits:quotes.reduce((n,q)=>n+q.maximumCredits,0)}
}
