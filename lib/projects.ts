import 'server-only'
import { requireUser } from './auth'
import { z } from 'zod'
export async function listProjects() {
  const { supabase } = await requireUser()
  const { data, error } = await supabase.from('projects').select('*').order('created_at')
  if (error) throw error
  return data
}
export async function getProjectId(projectId?: string): Promise<string> {
  const { supabase } = await requireUser()
  let query = supabase.from('projects').select('id')
  query = projectId ? query.eq('id', z.uuid().parse(projectId)) : query.eq('title', 'The Long Table')
  const { data, error } = await query.single()
  if (error) throw error
  return data.id
}
