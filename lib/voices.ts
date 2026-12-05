import 'server-only'
import {narrationAudioSection} from './narration-format'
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

/**
 * Buzzy's chat takes images and video, no audio files. Its own way around that is a download link per recording.
 * This builds the message to paste there: one link per approved recording, valid for 24 hours, with speaker, shot and line.
 */
export async function buzzyAudioLinks(projectId?: string) {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('shots').select('no,vo,speaker_asset_id,tries(kind,decision,file_path,created_at)').eq('project_id', id).is('archived_at', null).not('vo', 'is', null).order('no')
  if (error) throw error
  const { data: assets, error: ae } = await supabase.from('assets').select('id,name')
  if (ae) throw ae
  const rows: string[] = []
  let onCamera = 0
  let over = false
  for (const s of data) {
    const take = s.tries.filter((t) => t.kind === 'voice' && t.decision === 'approved' && t.file_path).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
    if (!take) continue
    const url = await signedMediaUrl(take.file_path, 86400)
    const who = assets.find((a) => a.id === s.speaker_asset_id)?.name
    // Same rule as the hand-over package: the closing line of Shot 31 is a voice-over.
    const isOver = s.no === 31
    if (isOver) over = true; else onCamera++
    rows.push(`${rows.length + 1}. Shot ${s.no}, ${isOver ? `voice-over${who ? ` in the voice of ${who}` : ''}, nobody speaks on camera` : `spoken on camera by ${who ?? 'the character in the frame'}`}. Line: ${(s.vo ?? '').trim()}\n${url}`)
  }
  const {data:narration,error:ne}=await supabase.from('narration_lines').select('position,shot_from,shot_to,text,tries(kind,decision,file_path)').eq('project_id',id).order('position');if(ne)throw ne
  const narrated=[];for(const n of narration){const t=n.tries.find(t=>t.kind==='narration'&&t.decision==='approved');if(!t)continue;const url=await signedMediaUrl(t.file_path,86400);if(url)narrated.push({position:n.position,shotFrom:n.shot_from,shotTo:n.shot_to,text:n.text,decision:t.decision,url})}
  const section=narrationAudioSection(narrated)
  if (!rows.length) return { text: section, count: narrated.length }
  const text = `SPOKEN LINES AS AUDIO LINKS\n\nYour chat does not take audio files, so here is 1 download link per finished recording. The links work without sign-in for 24 hours. Download all ${rows.length} files now.\n\n${rows.join('\n\n')}\n\nHOW TO USE THEM\n${onCamera ? `- On-camera lines: the character speaks exactly this recording with synchronized lips. Feed the file into the generation of that shot as audio. If the model planned for a shot cannot take audio as input, use a model that can for that shot.\n- If a recording is longer than its shot, extend the shot. Never cut a line and never speed it up.\n` : ''}${over ? `- Voice-over: no lips move. Do not feed it into the video generation. Lay it over the picture when the film is assembled.\n` : ''}- These files are speech only. No music in any clip.\n\nBefore you plan anything, confirm for each of the ${rows.length} files that you could download it and tell me its length in seconds.`
  return { text: text+(section?'\n\n'+section:''), count: rows.length+narrated.length }
}
