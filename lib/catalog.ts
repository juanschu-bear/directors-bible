import 'server-only'
import { listModels } from '@/lib/production'
import { modelSpec, type ModelSpec } from '@/lib/buzzy/contracts'

// Models from the synced Buzzy catalog. Empty until Buzzy is connected and the models are loaded.
export async function catalog(kind: 'image' | 'clip'): Promise<ModelSpec[]> {
  const rows = await listModels(kind)
  return rows.flatMap((r) => { const p = modelSpec.safeParse(r.spec); return p.success ? [p.data] : [] })
}

export const pick = (list: string[], preferred: string[]) => preferred.find((p) => list.includes(p)) ?? list[0]
