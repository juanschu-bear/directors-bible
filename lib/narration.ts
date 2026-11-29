import 'server-only'
import {requireUser} from './auth'
import {getProjectId} from './projects'
export async function listNarration(projectId?:string){
 const {supabase}=await requireUser(),id=await getProjectId(projectId)
 const {data,error}=await supabase.from('narration_lines').select('*,tries(id,decision,created_at)').eq('project_id',id).order('position');if(error)throw error
 const {data:assets,error:ae}=await supabase.from('assets').select('id,voice_source');if(ae)throw ae
 const {data:jobs,error:je}=await supabase.from('production_jobs').select('narration_line_id,status').eq('project_id',id).eq('kind','narration').order('created_at',{ascending:false});if(je)throw je
 return data.map(n=>{const job=jobs.find(j=>j.narration_line_id===n.id);return {id:n.id,position:n.position,shotFrom:n.shot_from,shotTo:n.shot_to,text:n.text,speakerId:n.speaker_asset_id,voiceSource:assets.find(a=>a.id===n.speaker_asset_id)?.voice_source??'account',running:!!job&&['queued','submitting','polling','checking'].includes(job.status),failed:!!job&&['failed','needs_juan'].includes(job.status),takes:n.tries.sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(t=>({id:t.id,decision:t.decision,createdAt:t.created_at}))}})
}
