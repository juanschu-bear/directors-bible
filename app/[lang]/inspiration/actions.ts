'use server'

import { revalidatePath } from 'next/cache'
import { archiveInspiration } from '@/lib/inspiration'

export async function remove(id: string) { await archiveInspiration(id); revalidatePath('/[lang]', 'layout') }
