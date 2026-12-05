'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { selectProject } from '@/lib/project-actions'
import { START_TARGET } from '@/lib/start-shared'
import { hasLocale } from './dictionaries'

/** The start page shows every film, but each page works on the open one: this opens the film first, then goes to its page. */
export async function goTo(projectId: string, target: string, lang: string) {
  if (!hasLocale(lang) || !START_TARGET.test(target)) throw new Error('invalid_target')
  await selectProject(z.uuid().parse(projectId))
  redirect(`/${lang}${target}`)
}
