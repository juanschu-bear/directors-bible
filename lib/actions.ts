'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { editableRule } from './rule-validation'
const uuid = z.uuid()
const shotPatch = z.object({
  stillStatus: z.enum(['frei','pruefung','korrigieren','prompt','offen']).optional(),
  clipStatus: z.enum(['frei','pruefung','prompt','offen']).optional(),
  prompt: z.string().trim().min(1).max(20000).optional(),
  notes: z.string().max(20000).optional(), image_model: z.string().min(1).max(200).optional(),
  video_model: z.string().min(1).max(200).nullable().optional(),
  // Approving a reviewed still may clear the recheck flag; it can never be set from the UI.
  needs_recheck: z.literal(false).optional(),
}).strict().refine((value) => Object.keys(value).length > 0)
const rulePatch = editableRule
function refresh() { revalidatePath('/[lang]', 'layout') }
export async function updateShot(id: string, patch: z.infer<typeof shotPatch>) {
  const { supabase } = await requireUser()
  const parsed=shotPatch.parse(patch);uuid.parse(id)
  if(parsed.stillStatus==='frei'||parsed.stillStatus==='korrigieren'){
    const {data:latest,error:le}=await supabase.from('tries').select('id').eq('shot_id',id).eq('kind','still').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle();if(le)throw le
    if(latest){const {error:de}=await supabase.rpc('decide_try',{p_try:latest.id,p_decision:parsed.stillStatus==='frei'?'approved':'rejected'});if(de)throw de}
    else if(parsed.stillStatus==='frei')throw new Error('no_still_to_approve')
  }
  const { data, error } = await supabase.from('shots').update(parsed).eq('id', id).select('*').single()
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
