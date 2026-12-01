'use server'

import { revalidatePath } from 'next/cache'
import { approveVariant, archiveClip, archiveMusic, archiveVariant, markPosted, requestFix, withdrawFix } from '@/lib/variants'

const done = () => revalidatePath('/[lang]', 'layout')

export async function approve(id: string) { await approveVariant(id); done() }
export async function fix(id: string, form: FormData) { await requestFix(id, String(form.get('note') ?? '')); done() }
export async function unfix(id: string) { await withdrawFix(id); done() }
export async function posted(id: string, form: FormData) {
  await markPosted(id, { platform: String(form.get('platform')), account: String(form.get('account') ?? '') })
  done()
}
export async function remove(id: string) { await archiveVariant(id); done() }
export async function removeMusic(id: string) { await archiveMusic(id); done() }
export async function removeClip(id: string) { await archiveClip(id); done() }
