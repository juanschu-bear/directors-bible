import 'server-only'
import {adminClient} from '../supabase/admin'
import {accountClient} from './account'
import {ElevenClient,ElevenError} from './client'
import type {Database} from '../supabase/database.types'
type Job=Database['public']['Tables']['production_jobs']['Row']
/** Called only after the shared queued -> submitting claim. Never retry a paid POST. */
export async function submitAccountVoice(j:Job,provider?:ElevenClient){const db=adminClient();try{
 const api=provider??await accountClient(j.user_id),params=j.parameters as {voiceId:string}
 const audio=await api.speak(params.voiceId,j.prompt),path=`${j.user_id}/job-${j.id}-${j.attempt}.mp3`
 const upload=await db.storage.from('production-media').upload(path,audio,{contentType:'audio/mpeg',upsert:true});if(upload.error)throw new ElevenError('elevenlabs_failed',500)
 const {error}=await db.from('tries').insert({user_id:j.user_id,shot_id:j.shot_id,narration_line_id:j.narration_line_id,kind:j.kind==='narration'?'narration':'voice',source:'elevenlabs',file_path:path,prompt_used:j.prompt,job_id:j.id,job_attempt:j.attempt,credits_used:0,actual_credits:0,decision:'pending'});if(error)throw new ElevenError('elevenlabs_failed',500)
 const ledger=await db.from('credit_ledger').update({status:'spent',amount:0}).eq('job_id',j.id).eq('attempt',j.attempt);if(ledger.error)throw new ElevenError('elevenlabs_failed',500)
 const saved=await db.from('production_jobs').update({status:'complete',error:null,provider_status:200}).eq('id',j.id);if(saved.error)throw new ElevenError('elevenlabs_failed',500);return 'complete'
 }catch(e){const error=e instanceof ElevenError?e:new ElevenError('elevenlabs_failed',502);await db.from('production_jobs').update({status:'needs_juan',error:error.code,provider_status:error.status}).eq('id',j.id);return 'needs_juan'}}
