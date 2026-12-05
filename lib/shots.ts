import 'server-only'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { signedMediaUrl } from './media'
import { z } from 'zod'
import type { Database } from './supabase/database.types'

export type StillStatus = 'frei' | 'pruefung' | 'korrigieren' | 'prompt' | 'offen'
export type ClipStatus = 'frei' | 'pruefung' | 'prompt' | 'offen'

export type Shot = {
  no: number
  act: number
  actName: string
  actSub: string
  desc: string
  action: string
  size: string
  angle: string
  move: string
  dur: number
  purpose: string
  prompt: string
  attach: string
  vo: string | null
  stillStatus: StillStatus
  clipStatus: ClipStatus
}

export function formatSeconds(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value) + ' s'
}

export type ShotRecord = Database['public']['Tables']['shots']['Row'] & Pick<Shot, 'stillStatus' | 'clipStatus'>
export type TryRecord = Database['public']['Tables']['tries']['Row']
export type ShotSummary = ShotRecord & { latestTry: TryRecord | null; thumbnailUrl: string | null; stillPath: string | null }

export async function listShots(projectId?: string): Promise<ShotSummary[]> {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('shots').select('*, tries(*)').eq('project_id', id).is('archived_at',null).order('no')
    .order('created_at', { referencedTable: 'tries', ascending: false })
    .order('id', { referencedTable: 'tries', ascending: false }).limit(1, { referencedTable: 'tries' })
  if (error) throw error
  // The stills come in their own query. Embedding the same table twice let the 1-row limit of the first embed cut the second one too, so an older approved attempt was never found.
  const { data: stills, error: se } = await supabase.from('tries').select('id,shot_id,decision,created_at,file_path,thumbnail_path').in('shot_id', data.map((x) => x.id)).eq('kind', 'still').order('created_at', { ascending: false })
  if (se) throw se
  return Promise.all(data.map(async ({ tries, ...shot }) => {
    const mine = stills.filter((x) => x.shot_id === shot.id)
    // The approved still represents the shot; without one, the newest attempt does.
    const pick = mine.find((x) => x.decision === 'approved') ?? mine[0]
    // stillPath is the approved still only: it is what a video block sends along as its image.
    return { ...shot, latestTry: tries[0] ?? null, thumbnailUrl: pick ? await signedMediaUrl(pick.thumbnail_path ?? pick.file_path) : null, stillPath: pick?.decision === 'approved' ? pick.file_path : null }
  })) as Promise<ShotSummary[]>
}

export async function getShot(no: number, projectId?: string): Promise<(ShotRecord & { tries: (TryRecord & { signedUrl: string | null })[] }) | null> {
  z.number().int().positive().parse(no)
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('shots').select('*, tries(*)').eq('project_id', id).is('archived_at',null).eq('no', no)
    .order('created_at', { referencedTable: 'tries', ascending: false }).order('id', { referencedTable: 'tries', ascending: false }).maybeSingle()
  if (error) throw error
  if (!data) return null
  return { ...data, tries: await Promise.all(data.tries.map(async (attempt) => ({ ...attempt, signedUrl: await signedMediaUrl(attempt.file_path) }))) } as ShotRecord & { tries: (TryRecord & { signedUrl: string | null })[] }
}
