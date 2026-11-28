'use server'

import { setMonthlyCreditLimit } from '@/lib/production-actions'
import { getProjectId } from '@/lib/projects'

export async function saveLimit(form: FormData) {
  const limit = Number(form.get('limit'))
  if (!Number.isFinite(limit) || limit < 0) return
  await setMonthlyCreditLimit(await getProjectId(), Math.floor(limit))
}
