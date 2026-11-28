'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireUser } from './auth'
import { getProjectId } from './projects'
const uuid = z.uuid()
const shotPatch = z.object({
  stillStatus: z.enum(['frei','pruefung','korrigieren','prompt','offen']).optional(),
  clipStatus: z.enum(['frei','pruefung','prompt','offen']).optional(),
  notes: z.string().max(20000).optional(), image_model: z.string().min(1).max(200).optional(),
  video_model: z.string().min(1).max(200).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0)
const rulePatch = z.object({
  category: z.string().min(1).max(200).optional(), name: z.string().min(1).max(200).optional(),
  severity: z.enum(['blocker','warning']).optional(), prompt_text: z.string().min(1).max(20000).optional(),
  check_text: z.string().min(1).max(20000).optional(), status: z.enum(['draft','approved','inactive']).optional(),
  applies_to: z.object({ all: z.boolean().optional(), locations: z.array(uuid).optional(), characters: z.array(uuid).optional() }).strict().optional(),
}).strict().refine((value) => Object.keys(value).length > 0)
function refresh() { revalidatePath('/[lang]', 'layout') }
export async function updateShot(id: string, patch: z.infer<typeof shotPatch>) {
  const { supabase } = await requireUser()
  const { data, error } = await supabase.from('shots').update(shotPatch.parse(patch)).eq('id', uuid.parse(id)).select('*').single()
  if (error) throw error
  refresh(); return data
}
export async function updateRule(id: string, patch: z.infer<typeof rulePatch>) {
  const { supabase } = await requireUser()
  const { data, error } = await supabase.from('bible_rules').update(rulePatch.parse(patch)).eq('id', uuid.parse(id)).select('*').single()
  if (error) throw error
  refresh(); return data
}
export async function createAsset(input: { projectId?: string; kind: 'location' | 'character' | 'prop'; name: string; description?: string; prompt?: string }) {
  const parsed = z.object({ projectId: uuid.optional(), kind: z.enum(['location','character','prop']), name: z.string().min(1).max(200), description: z.string().max(20000).optional(), prompt: z.string().max(20000).optional() }).strict().parse(input)
  const { supabase, userId } = await requireUser()
  const { projectId, ...asset } = parsed
  const { data, error } = await supabase.from('assets').insert({ ...asset, user_id: userId, project_id: await getProjectId(projectId) }).select('*').single()
  if (error) throw error
  refresh(); return data
}
export async function createAssetView(assetId: string, view: string) {
  const { supabase, userId } = await requireUser()
  const { data, error } = await supabase.from('asset_views').upsert({ asset_id: uuid.parse(assetId), user_id: userId, view: z.string().trim().min(1).max(120).parse(view), deleted_at: null }, { onConflict: 'asset_id,view' }).select('*').single()
  if (error) throw error
  refresh(); return data
}
