import 'server-only'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { signedMediaUrl } from './media'

/** Every shot with a spoken line: who speaks it, which voice that figure has, and the recorded takes. */
export async function listVoiceLines(projectId?: string) {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('shots').select('id,no,vo,speaker_asset_id,tries(id,kind,decision,file_path,created_at)').eq('project_id', id).is('archived_at', null).not('vo', 'is', null).order('no')
  if (error) throw error
  const { data: jobs, error: je } = await supabase.from('production_jobs').select('shot_id,status,error,created_at').eq('project_id', id).eq('kind', 'voice').order('created_at', { ascending: false })
  if (je) throw je
  const {data:assets,error:ae}=await supabase.from('assets').select('id,voice_source');if(ae)throw ae
  return Promise.all(data.filter((s) => (s.vo ?? '').trim()).map(async (s) => {
    const takes = s.tries.filter((t) => t.kind === 'voice').sort((a, b) => b.created_at.localeCompare(a.created_at))
    const last = jobs.find((j) => j.shot_id === s.id)
    return {
      shotId: s.id, no: s.no, line: s.vo as string, speakerId: s.speaker_asset_id,voiceSource:assets.find(a=>a.id===s.speaker_asset_id)?.voice_source??'buzzy',
      running: !!last && ['queued', 'submitting', 'polling', 'checking', 'running', 'executing'].includes(last.status),
      failed: !!last && ['failed', 'needs_juan'].includes(last.status) && takes.length === 0,
      takes: await Promise.all(takes.map(async (t) => ({ id: t.id, decision: t.decision, createdAt: t.created_at, url: await signedMediaUrl(t.file_path) }))),
    }
  }))
}
