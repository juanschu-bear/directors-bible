'use server'

import { revalidatePath } from 'next/cache'
import { archiveInspiration } from '@/lib/inspiration'
import { setInspirationCategory } from '@/lib/knowledge'
import { redirect } from 'next/navigation'
import { inspirationIdea } from '@/lib/inspiration'
import { requireUser } from '@/lib/auth'
import { createProject, selectProject } from '@/lib/project-actions'

export async function remove(id: string) { await archiveInspiration(id); revalidatePath('/[lang]', 'layout') }
export async function sort(id: string, form: FormData) { await setInspirationCategory(id, String(form.get('category') ?? '')); revalidatePath('/[lang]', 'layout') }

/**
 * An idea that is developed becomes a project of its own, so its writing steps never land in the film that happens to be open.
 * A project of that name in which nothing was written yet (or only failed tries) is taken again instead of making a second one.
 */
export async function develop(ref: string, lang: string) {
  const idea = await inspirationIdea(ref)
  if (!idea) throw new Error('idea_not_found')
  const title = (idea.title.trim() || 'Idee').slice(0, 200)
  const { supabase } = await requireUser()
  const { data: same, error } = await supabase.from('projects').select('id,stage_runs(status)').eq('title', title).is('archived_at', null).limit(5)
  if (error) throw error
  const empty = same.find((p) => p.stage_runs.every((r) => r.status === 'failed'))
  if (empty) await selectProject(empty.id)
  else await createProject({ title, target_length: 30, aspect_ratio: '9:16' })
  redirect(`/${lang}/write?idea=${ref}`)
}
