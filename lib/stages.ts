import 'server-only'
import {z} from 'zod'
import {requireUser} from './auth'
import {getProjectId} from './projects'
import {runStageWithClient} from './ai/stage-runner'
import {AnthropicProvider,writingModel} from './ai/anthropic'
import type {AIProvider} from './ai/provider'
export async function listPrompts(stage?:number){
 const {supabase}=await requireUser();let query=supabase.from('prompt_versions').select('*').order('slug').order('version',{ascending:false});if(stage)query=query.eq('stage',z.number().int().min(1).max(8).parse(stage));const {data,error}=await query;if(error)throw error;return data
}
export async function listStageRuns(projectId?:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('stage_runs').select('*').eq('project_id',await getProjectId(projectId)).order('created_at',{ascending:false});if(error)throw error;return data
}
export const stageRequest=z.object({projectId:z.uuid().optional(),stage:z.number().int().min(1).max(8),promptVersionId:z.uuid(),values:z.record(z.string(),z.string().max(100000))}).strict()
export async function runStage(input:z.infer<typeof stageRequest>,onEvent:(event:object)=>void,provider:AIProvider=new AnthropicProvider()){
 const args=stageRequest.parse(input),{supabase,userId}=await requireUser()
 return runStageWithClient(supabase,userId,await getProjectId(args.projectId),args,onEvent,provider,writingModel())
}

/** Only the active approval, never a draft or superseded shot plan. */
export async function approvedStudioPlan(projectId:string) {
  const {supabase}=await requireUser()
  const {data,error}=await supabase.from('stage_runs').select('output')
    .eq('project_id',projectId).eq('stage',8).eq('status','approved').maybeSingle()
  if(error)throw error
  return data?.output
}
