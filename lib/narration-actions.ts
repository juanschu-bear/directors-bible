'use server'
import {z} from 'zod'
import {requireUser} from './auth'
import {getProjectId} from './projects'
import {adminClient} from './supabase/admin'
import {accountClient} from './elevenlabs/account'
import {listPrices} from './prices'
import {modelSpec} from './buzzy/contracts'
import {startGeneration} from './production-actions'
import {listNarration} from './narration'
const line=z.object({id:z.uuid().optional(),shotFrom:z.number().int().positive(),shotTo:z.number().int().positive(),text:z.string().trim().min(1).max(100000),speakerId:z.uuid().nullable()}).strict().refine(v=>v.shotTo>=v.shotFrom)
export async function saveNarration(projectId:string,lines:z.input<typeof line>[]){const {supabase}=await requireUser();const {error}=await supabase.rpc('save_narration',{p_project:await getProjectId(projectId),p_lines:z.array(line).max(200).parse(lines)});if(error)throw error;return listNarration(projectId)}
export async function quoteNarrationLine(projectId:string,lineId:string,model='eleven_v4'){
 z.literal('eleven_v4').parse(model);const {supabase,userId}=await requireUser(),id=await getProjectId(projectId)
 const {data:n,error}=await supabase.from('narration_lines').select('*').eq('id',z.uuid().parse(lineId)).eq('project_id',id).single();if(error)throw error
 if(!n.speaker_asset_id)throw Error('speaker_missing')
 const {data:a,error:ae}=await supabase.from('assets').select('*').eq('id',n.speaker_asset_id).eq('kind','character').is('deleted_at',null).single();if(ae)throw ae;if(!a.voice_id||a.voice_provider!=='elevenlabs')throw Error('voice_missing')
 if(id==='8e283098-da84-4a98-b51b-99c0b54ce570'&&a.voice_source!=='account')throw Error('narration_account_required')
 const {data:busy,error:be}=await supabase.from('production_jobs').select('id').eq('narration_line_id',n.id).in('status',['queued','submitting','polling','checking']);if(be)throw be;if(busy.length)throw Error('narration_running')
 let credits=0,priceKnown=true
 if(a.voice_source==='account'){await accountClient(userId)}else{const {data:m,error:me}=await supabase.from('model_catalog').select('spec,synced_at').eq('id',model).single();if(me)throw me;if(Date.now()-new Date(m.synced_at).getTime()>86400000)throw Error('model_catalog_stale');if(n.text.length>modelSpec.parse(m.spec).maxPrompt)throw Error('voice_model_limits');const rate=(await listPrices()).find(p=>p.model===model&&p.resolution==='voice'&&p.per==='generation');credits=rate?.credits??0;priceKnown=!!rate}
 const {data,error:je}=await adminClient().from('production_jobs').insert({user_id:userId,project_id:id,narration_line_id:n.id,kind:'narration',model,prompt:n.text,parameters:{provider:'elevenlabs',mode:'text_to_speech',voiceId:a.voice_id},credits,voice_source:a.voice_source,character_count:Array.from(n.text).length,max_attempts:1}).select().single();if(je)throw je;return {...data,maximumCredits:credits,priceKnown}
}
export async function quoteAllNarration(projectId:string,model='eleven_v4'){const lines=await listNarration(projectId),quotes=[],skipped=[];for(const n of lines){if(n.running||n.takes.some(t=>t.decision==='approved'))continue;try{quotes.push({position:n.position,...await quoteNarrationLine(projectId,n.id,model)})}catch(e){skipped.push({position:n.position,reason:e instanceof Error?e.message:'quote_failed'})}}return {quotes,skipped,maximumCredits:quotes.reduce((sum,q)=>sum+q.maximumCredits,0)}}
export async function startNarrationLine(jobId:string,confirmedMaximumCredits:number){const {supabase}=await requireUser();const {error}=await supabase.from('production_jobs').select('id').eq('id',z.uuid().parse(jobId)).eq('kind','narration').single();if(error)throw error;return startGeneration(jobId,confirmedMaximumCredits)}
export async function startAllNarration(jobs:{jobId:string;confirmedMaximumCredits:number}[]){const p=z.array(z.object({jobId:z.uuid(),confirmedMaximumCredits:z.number().nonnegative()})).max(200).parse(jobs);const started=[],failed=[];for(const j of p){try{started.push(await startNarrationLine(j.jobId,j.confirmedMaximumCredits))}catch(e){failed.push({jobId:j.jobId,reason:e instanceof Error?e.message:'start_failed'})}}return {started,failed}}
