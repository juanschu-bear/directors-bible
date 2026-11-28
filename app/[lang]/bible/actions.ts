'use server'

import { updateRule } from '@/lib/actions'

export async function saveRule(id: string, form: FormData) {
  const severity = String(form.get('severity'))
  const status = String(form.get('status'))
  await updateRule(id, {
    name: String(form.get('name') ?? '').trim(),
    category: String(form.get('category') ?? '').trim(),
    severity: severity === 'warning' ? 'warning' : 'blocker',
    status: status === 'draft' || status === 'inactive' ? status : 'approved',
    prompt_text: String(form.get('prompt_text') ?? '').trim(),
    check_text: String(form.get('check_text') ?? '').trim(),
  })
}
