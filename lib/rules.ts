import 'server-only'
import { requireUser } from './auth'
import { getProjectId } from './projects'
export async function listRules(projectId?: string) {
  const { supabase } = await requireUser()
  const { data, error } = await supabase.from('bible_rules').select('*').eq('project_id', await getProjectId(projectId)).order('category')
  if (error) throw error
  return data
}
export async function listProposals(projectId?:string,status:'pending'|'accepted'|'rejected'='pending'){
 const {supabase}=await requireUser()
 if(!['pending','accepted','rejected'].includes(status))throw new Error('invalid_status')
 const {data,error}=await supabase.from('rule_proposals').select('*').eq('project_id',await getProjectId(projectId)).eq('status',status).order('created_at',{ascending:false})
 if(error)throw error;return data
}
