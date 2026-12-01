'use server'

import { revalidatePath } from 'next/cache'
import { archiveInspiration } from '@/lib/inspiration'
import { setInspirationCategory } from '@/lib/knowledge'

export async function remove(id: string) { await archiveInspiration(id); revalidatePath('/[lang]', 'layout') }
export async function sort(id: string, form: FormData) { await setInspirationCategory(id, String(form.get('category') ?? '')); revalidatePath('/[lang]', 'layout') }
