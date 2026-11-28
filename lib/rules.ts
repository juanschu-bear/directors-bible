import 'server-only'
import { requireUser } from './auth'
import { getProjectId } from './projects'
export async function listRules(projectId?: string) {
  const { supabase } = await requireUser()
  const { data, error } = await supabase.from('bible_rules').select('*').eq('project_id', await getProjectId(projectId)).order('category')
  if (error) throw error
  return data
}
