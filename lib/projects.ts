import 'server-only'
import { requireUser } from './auth'
import { z } from 'zod'
import { signedMediaUrl } from './media'
export async function listProjects(includeArchived=false){
 const {supabase}=await requireUser();let query=supabase.from('projects').select('*').order('created_at');if(!includeArchived)query=query.is('archived_at',null)
 const {data,error}=await query;if(error)throw error;return data
}
export async function getProjectId(projectId?:string):Promise<string>{
 const {supabase,userId}=await requireUser()
 if(projectId){const {data,error}=await supabase.from('projects').select('id').eq('id',z.uuid().parse(projectId)).is('archived_at',null).single();if(error)throw error;return data.id}
 const pref=await supabase.from('user_preferences').select('active_project_id').eq('user_id',userId).maybeSingle();if(pref.error)throw pref.error
 if(pref.data?.active_project_id){const {data,error}=await supabase.from('projects').select('id').eq('id',pref.data.active_project_id).is('archived_at',null).maybeSingle();if(error)throw error;if(data)return data.id}
 const {data,error}=await supabase.from('projects').select('id').is('archived_at',null).order('created_at').limit(1).single();if(error)throw error;return data.id
}
/** Every project with what the overview shows: how far it is and 1 approved image as its cover. */
export async function listProjectCards(){
 const {supabase}=await requireUser()
 const {data:projects,error}=await supabase.from('projects').select('*').order('created_at',{ascending:false});if(error)throw error
 const active=await getProjectId().catch(()=>null)
 return Promise.all(projects.map(async p=>{
  const {data:shots,error:se}=await supabase.from('shots').select('id,no,dur,stillStatus').eq('project_id',p.id).is('archived_at',null).order('no');if(se)throw se
  let cover:string|null=null
  if(shots.length){const {data:t,error:te}=await supabase.from('tries').select('file_path,thumbnail_path,shot_id').in('shot_id',shots.map(s=>s.id)).eq('kind','still').eq('decision','approved').limit(200);if(te)throw te
   const first=shots.map(s=>t.find(x=>x.shot_id===s.id)).find(Boolean);cover=first?await signedMediaUrl(first.thumbnail_path??first.file_path):null}
  return {...p,active:p.id===active,shots:shots.length,approved:shots.filter(s=>s.stillStatus==='frei').length,seconds:shots.reduce((n,s)=>n+Number(s.dur),0),cover}
 }))
}

export async function filmSettings(projectId:string) {
 const {supabase}=await requireUser()
 const {data,error}=await supabase.from('projects').select('title,aspect_ratio').eq('id',projectId).is('archived_at',null).single()
 if(error)throw error
 return data
}
