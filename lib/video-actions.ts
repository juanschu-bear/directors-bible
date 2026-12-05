'use server'
import {z} from 'zod'
import {start} from 'workflow/api'
import {requireUser} from './auth'
import {adminClient} from './supabase/admin'
import {getProjectId} from './projects'
import {blockPlan,durationForModel} from './video-plan'
import {modelSpec} from './buzzy/contracts'
import {assembleFilm} from '../workflows/video'
export async function splitBlock(projectId:string,blockId:string,afterShot:number){const {supabase}=await requireUser();const {error}=await supabase.rpc('edit_blocks',{p_project:z.uuid().parse(projectId),p_operation:'split',p_ids:[z.uuid().parse(blockId)],p_cut:z.number().int().positive().parse(afterShot)});if(error)throw error}
export async function mergeBlocks(projectId:string,firstId:string,secondId:string){const {supabase}=await requireUser();const {error}=await supabase.rpc('edit_blocks',{p_project:z.uuid().parse(projectId),p_operation:'merge',p_ids:z.array(z.uuid()).parse([firstId,secondId])});if(error)throw error}
export async function reorderBlocks(projectId:string,blockIds:string[]){const {supabase}=await requireUser();const {error}=await supabase.rpc('edit_blocks',{p_project:z.uuid().parse(projectId),p_operation:'reorder',p_ids:z.array(z.uuid()).min(1).parse(blockIds)});if(error)throw error}
export async function configureBlock(blockId:string,input:{model:string;quality:'draft'|'final';resolution?:string;strategy:'single'|'combined';promptForm:'continuous'|'timestamped';references?:string[];prompt?:string}){
 const p=z.object({model:z.string(),quality:z.enum(['draft','final']),resolution:z.string().optional(),strategy:z.enum(['single','combined']),promptForm:z.enum(['continuous','timestamped']),references:z.array(z.string()).max(16).default([]),prompt:z.string().min(1).max(32000).optional()}).strict().parse(input)
 const {supabase,userId}=await requireUser(),{data:b,error}=await supabase.from('video_blocks').select('*').eq('id',z.uuid().parse(blockId)).is('archived_at',null).single();if(error)throw error
 const {data:m,error:me}=await supabase.from('model_catalog').select('spec').eq('id',p.model).single();if(me)throw me;const model=modelSpec.parse(m.spec)
 const {data:shots,error:se}=await supabase.from('shots').select('*').eq('project_id',b.project_id).is('archived_at',null).gte('no',b.shot_from).lte('no',b.shot_to).order('no');if(se)throw se
 if(!shots.length||p.strategy==='single'&&shots.length!==1)throw new Error('single_strategy_requires_one_shot')
 for(const path of p.references)if(!path.startsWith(userId+'/'))throw new Error('foreign_reference')
 if(p.resolution&&!model.resolutions.includes(p.resolution))throw Error('unsupported_resolution');
 const {data:voices,error:ve}=await supabase.from('tries').select('shot_id').in('shot_id',shots.map(s=>s.id)).eq('kind','voice').eq('decision','approved');if(ve)throw ve;
 const plan=blockPlan(shots.map(s=>({...s,hasAudio:voices.some(v=>v.shot_id===s.id)})),p.promptForm),duration=durationForModel(plan.duration,model),prompt=p.prompt??plan.prompt
 if(prompt.length>model.maxPrompt||p.references.length>model.maxRefs)throw new Error('model_limits_exceeded')
 const {data,error:ue}=await supabase.from('video_blocks').update({model:p.model,quality:p.quality,resolution:p.resolution??b.resolution,strategy:p.strategy,prompt_form:p.promptForm,prompt,cut_plan:plan.cuts,generation_duration:duration,reference_paths:p.references,status:'draft'}).eq('id',b.id).select().single();if(ue)throw ue;return data
}
export async function decideTry(tryId:string,decision:'approved'|'rejected'){const {supabase}=await requireUser();const {data,error}=await supabase.rpc('decide_try',{p_try:z.uuid().parse(tryId),p_decision:z.enum(['approved','rejected']).parse(decision)});if(error)throw error;return data}
export async function createFinalCut(projectId?:string){const {userId}=await requireUser(),id=await getProjectId(projectId),db=adminClient();const {data,error}=await db.from('media_exports').insert({user_id:userId,project_id:id,kind:'final_cut'}).select().single();if(error)throw error;try{const run=await start(assembleFilm,[data.id]);await db.from('media_exports').update({workflow_id:run.runId}).eq('id',data.id);return {...data,workflow_id:run.runId}}catch{await db.from('media_exports').update({status:'failed',error:'dispatch_failed'}).eq('id',data.id);throw new Error('dispatch_failed')}}
