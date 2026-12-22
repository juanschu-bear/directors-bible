'use server'

import { z } from 'zod'
import { ratios } from '@/lib/film-format'
import { redirect } from 'next/navigation'
import { selectProject, createProject, renameProject, archiveProject, restoreProject } from '@/lib/project-actions'

export async function open(id: string, lang: string) {
  await selectProject(id)
  redirect(`/${lang}/film`)
}
export async function create(lang: string, form: FormData) {
  const title = String(form.get('title') ?? '').trim()
  if (!title) throw new Error('Title required')
  const seconds = Number(form.get('seconds'))
  await createProject({ title, aspect_ratio: z.enum(ratios).parse(form.get('format') ?? '16:9'), ...(seconds > 0 ? { target_length: seconds } : {}) })
  redirect(`/${lang}/write`)
}
export async function rename(id: string, form: FormData) {
  await renameProject(id, String(form.get('title') ?? ''))
}
export async function archive(id: string) {
  await archiveProject(id)
}
export async function restore(id: string) {
  await restoreProject(id)
}
