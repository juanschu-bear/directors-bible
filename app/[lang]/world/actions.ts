'use server'

import { createAsset } from '@/lib/actions'
import { deleteAsset, clearViewImage, replaceInShots } from '@/lib/asset-actions'

export async function addAsset(form: FormData) {
  const kind = String(form.get('kind'))
  if (kind !== 'location' && kind !== 'character' && kind !== 'prop') throw new Error('Invalid kind')
  const name = String(form.get('name') ?? '').trim()
  if (!name) throw new Error('Name required')
  // Characters get their 5 standard views from the database; other kinds get 1 image slot.
  const asset = await createAsset({ kind, name, description: String(form.get('description') ?? '') })
  if (kind !== 'character') {
    const { createAssetView } = await import('@/lib/actions')
    await createAssetView(asset.id, 'main')
  }
}

export async function removeAsset(id: string) {
  await deleteAsset(id)
}

export async function clearView(id: string) {
  await clearViewImage(id)
}

export async function reconnect(fromId: string, form: FormData) {
  const to = String(form.get('to') ?? '')
  if (!to) throw new Error('Target required')
  await replaceInShots(fromId, to)
}
