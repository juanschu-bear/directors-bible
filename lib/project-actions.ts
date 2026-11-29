'use server'
import { z } from 'zod'
import {requireUser} from './auth'
import {getProjectId} from './projects'
import {revalidatePath} from 'next/cache'
function refresh(){revalidatePath('/[lang]','layout')}
export async function selectProject(projectId:string){
 const {supabase,userId}=await requireUser();const id=await getProjectId(projectId)
 const {error}=await supabase.from('user_preferences').upsert({user_id:userId,active_project_id:id});if(error)throw error;refresh();return id
}
export async function createProject(input:{title:string;target_length?:number;language?:string;aspect_ratio?:string}){
 const value=z.object({title:z.string().trim().min(1).max(200),target_length:z.number().positive().max(36000).optional(),language:z.string().min(2).max(20).optional(),aspect_ratio:z.string().regex(/^\d+:\d+$/).optional()}).strict().parse(input)
 const {supabase,userId}=await requireUser();const {data,error}=await supabase.from('projects').insert({...value,user_id:userId}).select().single();if(error)throw error;await selectProject(data.id);return data
}
export async function renameProject(projectId:string,title:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('projects').update({title:z.string().trim().min(1).max(200).parse(title)}).eq('id',z.uuid().parse(projectId)).select().single();if(error)throw error;refresh();return data
}
export async function archiveProject(projectId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('projects').update({archived_at:new Date().toISOString()}).eq('id',z.uuid().parse(projectId)).select().single();if(error)throw error;refresh();return data
}
export async function restoreProject(projectId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('projects').update({archived_at:null}).eq('id',z.uuid().parse(projectId)).select().single();if(error)throw error;refresh();return data
}
