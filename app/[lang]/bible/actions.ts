'use server'

import { updateRule } from '@/lib/actions'
import { createRule, deleteRule, acceptProposal, rejectProposal } from '@/lib/rule-actions'

const fields = (form: FormData) => ({
  name: String(form.get('name') ?? '').trim(),
  category: String(form.get('category') ?? '').trim(),
  severity: (String(form.get('severity')) === 'warning' ? 'warning' : 'blocker') as 'warning' | 'blocker',
  prompt_text: String(form.get('prompt_text') ?? '').trim(),
  check_text: String(form.get('check_text') ?? '').trim(),
})

export async function saveRule(id: string, form: FormData) {
  const status = String(form.get('status'))
  // The typed text replaces the translated names, so the rule shows what was typed in every language.
  const f = fields(form)
  await updateRule(id, { ...f, name_i18n: { de: f.name, en: f.name, es: f.name }, category_i18n: { de: f.category, en: f.category, es: f.category }, status: status === 'draft' || status === 'inactive' ? status : 'approved' })
}

export async function addRule(form: FormData) {
  await createRule({ ...fields(form), applies_to: { all: true } })
}

export async function removeRule(id: string) { await deleteRule(id) }
export async function accept(id: string) { await acceptProposal(id) }
export async function reject(id: string) { await rejectProposal(id) }
