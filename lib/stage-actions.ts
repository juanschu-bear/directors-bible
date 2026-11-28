'use server'
import {z} from 'zod'
import {requireUser} from './auth'
import {stageOutput,extractPlaceholders} from './stage-contract'
import {revalidatePath} from 'next/cache'
export async function approveStage(runId:string){const {supabase}=await requireUser();const {data,error}=await supabase.rpc('approve_stage',{p_id:z.uuid().parse(runId)});if(error)throw error;revalidatePath('/[lang]','layout');return data}
export async function reopenStage(runId:string){const {supabase}=await requireUser();const {data,error}=await supabase.rpc('reopen_stage',{p_id:z.uuid().parse(runId)});if(error)throw error;revalidatePath('/[lang]','layout');return data}
export async function editStageRun(runId:string,output:unknown){
 const {supabase}=await requireUser();const {data:run,error}=await supabase.from('stage_runs').select('stage').eq('id',z.uuid().parse(runId)).eq('status','draft').single();if(error)throw error
 const saved=await supabase.from('stage_runs').update({output:stageOutput(run.stage).parse(output)}).eq('id',runId).eq('status','draft').select().single();if(saved.error)throw saved.error;return saved.data
}
export async function savePromptVersion(input:{slug:string;name:string;stage?:number;text:string;placeholders?:string[]}){
 const args=z.object({slug:z.string().regex(/^[a-z0-9-]+$/),name:z.string().min(1).max(200),stage:z.number().int().min(1).max(8).optional(),text:z.string().min(1).max(100000),placeholders:z.array(z.string().min(1)).optional()}).strict().parse(input)
 const {supabase}=await requireUser();const {data,error}=await supabase.rpc('new_prompt_version',{p_slug:args.slug,p_name:args.name,p_stage:args.stage??0,p_text:args.text,p_placeholders:args.placeholders??extractPlaceholders(args.text)});if(error)throw error;return data
}
