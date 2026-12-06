'use server'

import { setMonthlyCreditLimit, recoverJob, settleJob } from '@/lib/production-actions'
import { getProjectId } from '@/lib/projects'
import { setPrice } from '@/lib/prices'
import { revalidatePath } from 'next/cache'

export async function saveLimit(form: FormData) {
  const limit = Number(form.get('limit'))
  if (!Number.isFinite(limit) || limit < 0) return
  await setMonthlyCreditLimit(await getProjectId(), Math.floor(limit))
}

export async function savePrices(form: FormData) {
  const model = String(form.get('model') ?? '')
  if (!model) return
  for (const [key, value] of form.entries()) {
    if (!key.startsWith('credits:') || value === '') continue
    const resolution = key.slice('credits:'.length)
    const credits = Number(value)
    if (!Number.isFinite(credits) || credits < 0) continue
    const per = form.get(`per:${resolution}`) === 'second' ? 'second' : 'generation'
    await setPrice(model, resolution, credits, per)
  }
  revalidatePath('/[lang]/production', 'page')
}

export async function recover(jobId: string) {
  await recoverJob(jobId)
  revalidatePath('/[lang]/production', 'page')
}

/** Marks a job that needed a decision as done, so it leaves "Needs you" everywhere. */
export async function settle(jobId: string) {
  await settleJob(jobId)
  revalidatePath('/[lang]/production', 'page')
  revalidatePath('/[lang]', 'page')
}
