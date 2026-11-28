'use server'

import { createAsset, createAssetView } from '@/lib/actions'

const STANDARD_VIEWS = ['front', 'side', 'back', 'full body', 'face close-up']

export async function addAsset(form: FormData) {
  const kind = String(form.get('kind'))
  if (kind !== 'location' && kind !== 'character' && kind !== 'prop') throw new Error('Invalid kind')
  const name = String(form.get('name') ?? '').trim()
  if (!name) throw new Error('Name required')
  const asset = await createAsset({ kind, name, description: String(form.get('description') ?? '') })
  // Characters get the 5 standard views (spec D12); locations and props start with 1 image slot.
  for (const view of kind === 'character' ? STANDARD_VIEWS : ['main']) await createAssetView(asset.id, view)
}
