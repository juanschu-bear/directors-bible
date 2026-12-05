'use server'
import { z } from 'zod'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { ruleFields } from './rule-validation'
import { revalidatePath } from 'next/cache'
function refresh(){revalidatePath('/[lang]','layout')}
export async function createRule(input:z.infer<typeof ruleFields>&{projectId?:string;status?:'draft'|'approved'|'inactive'}){
 const parsed=ruleFields.extend({projectId:z.uuid().optional(),status:z.enum(['draft','approved','inactive']).default('approved')}).strict().parse(input)
 const {projectId,...fields}=parsed,{supabase,userId}=await requireUser()
 const {data,error}=await supabase.from('bible_rules').insert({...fields,project_id:await getProjectId(projectId),user_id:userId}).select().single();if(error)throw error;refresh();return data
}
export async function deleteRule(ruleId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('bible_rules').delete().eq('id',z.uuid().parse(ruleId)).select('id').single();if(error)throw error;refresh();return data
}
export async function acceptProposal(proposalId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.rpc('accept_rule_proposal',{p_id:z.uuid().parse(proposalId)});if(error)throw error;refresh();return data
}
export async function editProposal(proposalId:string,patch:Partial<z.infer<typeof ruleFields>>){
 const {supabase}=await requireUser();const fields=ruleFields.partial().strict().parse(patch)
 const {data,error}=await supabase.from('rule_proposals').update(fields).eq('id',z.uuid().parse(proposalId)).eq('status','pending').select().single();if(error)throw error;refresh();return data
}
export async function rejectProposal(proposalId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('rule_proposals').update({status:'rejected'}).eq('id',z.uuid().parse(proposalId)).eq('status','pending').select().single();if(error)throw error;refresh();return data
}
