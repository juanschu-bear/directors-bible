import 'server-only'
import { requireUser } from './auth'
import { z } from 'zod'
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
