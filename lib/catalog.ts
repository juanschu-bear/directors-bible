import 'server-only'
import { listModels } from '@/lib/production'
import { modelSpec, type ModelSpec } from '@/lib/buzzy/contracts'

// Models from the synced Buzzy catalog. Empty until Buzzy is connected and the models are loaded.
export async function catalog(kind: 'image' | 'clip' | 'voice'): Promise<ModelSpec[]> {
  const rows = await listModels(kind)
  return rows.flatMap((r) => { const p = modelSpec.safeParse(r.spec); return p.success ? [p.data] : [] })
}

export const pick = (list: string[], preferred: string[]) => preferred.find((p) => list.includes(p)) ?? list[0]

/** Readable model name for the surface. Buzzy's ids stay untouched everywhere else. */
export function modelLabel(name: string) {
  const known: Record<string, string> = { 'gpt': 'GPT', 'mj': 'Midjourney', 'wan3.0': 'Wan 3.0', 'gen4.5': 'Gen 4.5' }
  const core = name.replace(/^(dola|dreamina|doubao)-/, '').replace(/-\d{6}$/, '')
  if (core === name && /[A-Z]/.test(name) && name.includes(' ')) return name
  return core.split(/[-_]/).map((w) => known[w] ?? (/^\d+$/.test(w) ? w : /^v\d/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ').replace(/(\d) (\d)(?!\d)/g, '$1.$2').replace(/ Video$/, '')
}
