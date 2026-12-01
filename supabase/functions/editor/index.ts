// Editor access for "Cut and gallery", served by Supabase instead of the web app.
// The editor cuts versions outside the browser. It shows 1 key (EDITOR_API_KEY), which acts for exactly 1 user (EDITOR_USER_ID).
// Deploy with "Verify JWT" switched off: the function checks its own key.
//
//   GET  /functions/v1/editor                      the user's projects
//   GET  /functions/v1/editor?project=<id>         approved material of 1 project, uploaded clips, plus open corrections
//   POST /functions/v1/editor  {action:"begin",…}  write down a version, get upload links for film and preview image
//   POST /functions/v1/editor  {action:"complete", id}  check the uploaded film and show it in the gallery
//
// Director's Cut, the cut reported while it happens:
//   POST {action:"cut_begin", projectId, title}                      open a session, shown as live
//   POST {action:"cut_frame", sessionId, contentType, size}          upload link for 1 small picture; events point at its path
//   POST {action:"cut_events", sessionId, events:[{step,kind,data}]} what just happened, in order
//   POST {action:"cut_end", sessionId, status, variantId}            close the session and tie it to the delivered version
import { createClient } from 'npm:@supabase/supabase-js@2'
import { z } from 'npm:zod@4'

const BUCKET = 'production-media'
const CLIP_LIMIT = 500 * 1024 * 1024
const videoTypes = { 'video/mp4': 'mp4', 'video/quicktime': 'mov' } as const
const thumbTypes = { 'image/webp': 'webp', 'image/jpeg': 'jpg' } as const

const begin = z.object({
  action: z.literal('begin'),
  projectId: z.uuid(),
  title: z.string().trim().min(1).max(120),
  hook: z.string().trim().max(80).default(''),
  duration: z.number().positive().max(3600),
  width: z.number().int().positive().max(8192),
  height: z.number().int().positive().max(8192),
  subtitles: z.enum(['none', 'words', 'sentences']).default('none'),
  musicId: z.uuid().nullish(),
  musicLabel: z.string().trim().max(120).default(''),
  plan: z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length <= 200_000, 'plan_too_large').default({}),
  contentType: z.enum(['video/mp4', 'video/quicktime']),
  size: z.number().int().positive().max(CLIP_LIMIT),
  thumbType: z.enum(['image/webp', 'image/jpeg']).optional(),
  replaces: z.uuid().optional(),
}).strict()
const complete = z.object({ action: z.literal('complete'), id: z.uuid() }).strict()

const STEPS = ['material', 'listen', 'select', 'pauses', 'timeline', 'music', 'check', 'deliver'] as const
const FRAME_LIMIT = 600 * 1024
const cutBegin = z.object({ action: z.literal('cut_begin'), projectId: z.uuid(), title: z.string().trim().min(1).max(120) }).strict()
const cutFrame = z.object({ action: z.literal('cut_frame'), sessionId: z.uuid(), contentType: z.enum(['image/webp', 'image/jpeg']), size: z.number().int().positive().max(FRAME_LIMIT) }).strict()
const cutEvents = z.object({
  action: z.literal('cut_events'), sessionId: z.uuid(),
  events: z.array(z.object({
    step: z.enum(STEPS), kind: z.string().regex(/^[a-z_]{1,24}$/),
    data: z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length <= 20_000, 'event_too_large').default({}),
    t: z.number().min(0).max(86_400).optional(),
  }).strict()).min(1).max(60),
}).strict()
const cutEnd = z.object({ action: z.literal('cut_end'), sessionId: z.uuid(), status: z.enum(['done', 'stopped']).default('done'), variantId: z.uuid().optional() }).strict()

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
class Fail extends Error {
  constructor(readonly status: number, code: string) { super(code) }
}

async function sameKey(given: string, expected: string) {
  const digest = async (v: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))
  const [a, b] = await Promise.all([digest(given), digest(expected)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}
async function editorUser(request: Request) {
  const key = Deno.env.get('EDITOR_API_KEY')
  const user = z.uuid().safeParse(Deno.env.get('EDITOR_USER_ID'))
  if (!key || key.length < 32 || !user.success) throw new Fail(503, 'editor_not_configured')
  const header = request.headers.get('authorization') ?? ''
  if (!header.startsWith('Bearer ') || !(await sameKey(header.slice(7), key))) throw new Fail(401, 'unauthorized')
  return user.data
}

function formatOf(width: number, height: number) {
  const r = width / height
  return r > 1.2 ? '16:9' : r < 0.85 ? '9:16' : '1:1'
}
function validClipHeader(bytes: Uint8Array) {
  return bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp'
}

Deno.serve(async (request) => {
  try {
    const userId = await editorUser(request)
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
    const must = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data }
    const ownProject = async (id: string) => {
      const p = must(await db.from('projects').select('id,title').eq('id', id).eq('user_id', userId).is('archived_at', null).maybeSingle())
      if (!p) throw new Fail(404, 'not_found')
      return p
    }
    const read = async (path: string | null) => {
      if (!path || !path.startsWith(`${userId}/`)) return null
      return must(await db.storage.from(BUCKET).createSignedUrl(path, 3600))!.signedUrl
    }
    const upload = async (path: string) => {
      const s = must(await db.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false }))!
      return { path, token: s.token, signedUrl: s.signedUrl }
    }

    if (request.method === 'GET') {
      const projectId = new URL(request.url).searchParams.get('project')
      if (!projectId) return json({ projects: must(await db.from('projects').select('id,title,aspect_ratio,target_length').eq('user_id', userId).is('archived_at', null).order('created_at')) })
      const project = await ownProject(z.uuid().parse(projectId))
      const shots = must(await db.from('shots').select('id,no,dur,vo,desc').eq('project_id', project.id).eq('user_id', userId).is('archived_at', null).order('no')) ?? []
      const blocks = must(await db.from('video_blocks').select('id,shot_from,shot_to').eq('project_id', project.id).eq('user_id', userId).is('archived_at', null).order('position')) ?? []
      const lines = must(await db.from('narration_lines').select('id,position,shot_from,shot_to,text').eq('project_id', project.id).eq('user_id', userId).order('position')) ?? []
      const tries = must(await db.from('tries').select('id,kind,shot_id,block_id,narration_line_id,file_path,check_details,created_at').eq('user_id', userId).eq('decision', 'approved').in('kind', ['clip', 'voice', 'narration']).order('created_at', { ascending: false })) ?? []
      const clips = [], voices = [], narration = []
      for (const t of tries) {
        const shot = shots.find((s) => s.id === t.shot_id)
        const block = blocks.find((b) => b.id === t.block_id)
        const line = lines.find((l) => l.id === t.narration_line_id)
        const duration = typeof t.check_details?.duration === 'number' ? t.check_details.duration : null
        if (t.kind === 'clip' && (shot || block)) clips.push({ id: t.id, shots: shot ? [shot.no, shot.no] : [block!.shot_from, block!.shot_to], description: shot?.desc ?? null, duration, url: await read(t.file_path) })
        else if (t.kind === 'voice' && shot) voices.push({ id: t.id, shot: shot.no, text: shot.vo, url: await read(t.file_path) })
        else if (t.kind === 'narration' && line) narration.push({ id: t.id, line: line.id, position: line.position, shots: [line.shot_from, line.shot_to], text: line.text, url: await read(t.file_path) })
      }
      clips.sort((a, b) => a.shots[0] - b.shots[0])
      voices.sort((a, b) => a.shot - b.shot)
      narration.sort((a, b) => a.position - b.position)
      const own = must(await db.from('source_clips').select('id,name,folder,duration,width,height,file_path').eq('project_id', project.id).eq('user_id', userId).eq('status', 'ready').is('archived_at', null).order('folder').order('name')) ?? []
      const takes = must(await db.from('voice_takes').select('id,folder,voice_name,model,text,file_path,created_at').eq('project_id', project.id).eq('user_id', userId).is('archived_at', null).order('created_at')) ?? []
      const music = must(await db.from('music_tracks').select('id,name,duration,file_path').eq('project_id', project.id).eq('user_id', userId).eq('status', 'ready').is('archived_at', null).order('created_at')) ?? []
      const variants = must(await db.from('variants').select('id,title,hook,format,duration,width,height,subtitles,music_id,music_label,plan,status,fix_note,fixed_note,posted,source,created_at,file_path').eq('project_id', project.id).eq('user_id', userId).neq('status', 'uploading').is('archived_at', null).order('created_at')) ?? []
      return json({
        project, clips, voices, narration,
        // Clips brought in from outside (made in another tool, filmed, older footage).
        uploads: await Promise.all(own.map(async ({ file_path, ...c }) => ({ ...c, url: await read(file_path) }))),
        // Takes spoken in the voice studio, with the text they speak.
        takes: await Promise.all(takes.map(async ({ file_path, voice_name, ...x }) => ({ ...x, voice: voice_name, url: await read(file_path) }))),
        music: await Promise.all(music.map(async ({ file_path, ...m }) => ({ ...m, url: await read(file_path) }))),
        // Every version in the gallery, without its cut plan; the plan and a link come with the open corrections.
        variants: variants.map(({ plan: _plan, file_path: _path, ...v }) => v),
        fixes: await Promise.all(variants.filter((v) => v.status === 'fix').map(async ({ file_path, fix_note, ...v }) => ({ ...v, note: fix_note, url: await read(file_path) }))),
      })
    }

    if (request.method !== 'POST') throw new Fail(405, 'method_not_allowed')
    const body = await request.json()

    if (body?.action === 'begin') {
      const { action: _a, ...v } = begin.parse(body)
      await ownProject(v.projectId)
      if (v.musicId && !must(await db.from('music_tracks').select('id').eq('id', v.musicId).eq('user_id', userId).eq('project_id', v.projectId).maybeSingle())) throw new Fail(404, 'not_found')
      if (v.replaces && !must(await db.from('variants').select('id').eq('id', v.replaces).eq('user_id', userId).eq('project_id', v.projectId).is('archived_at', null).maybeSingle())) throw new Fail(404, 'not_found')
      const id = crypto.randomUUID()
      const filePath = `${userId}/variant-${id}.${videoTypes[v.contentType]}`
      const thumbPath = v.thumbType ? `${userId}/variant-${id}-thumb.${thumbTypes[v.thumbType]}` : null
      must(await db.from('variants').insert({
        id, user_id: userId, project_id: v.projectId, title: v.title, hook: v.hook, format: formatOf(v.width, v.height), duration: v.duration, width: v.width, height: v.height,
        subtitles: v.subtitles, music_id: v.musicId ?? null, music_label: v.musicLabel, plan: v.plan, source: 'claude', replaces: v.replaces ?? null,
        file_path: filePath, thumbnail_path: thumbPath, content_type: v.contentType, byte_size: v.size,
      }))
      return json({ id, bucket: BUCKET, video: await upload(filePath), thumb: thumbPath ? await upload(thumbPath) : null })
    }

    if (body?.action === 'complete') {
      const { id } = complete.parse(body)
      const row = must(await db.from('variants').select('*').eq('id', id).eq('user_id', userId).maybeSingle())
      if (!row) throw new Fail(404, 'not_found')
      if (row.status !== 'uploading') return json({ id: row.id, status: row.status })
      const info = await db.storage.from(BUCKET).info(row.file_path)
      if (info.error) throw new Fail(400, 'upload_missing')
      if (info.data.size !== row.byte_size) throw new Fail(400, 'upload_metadata_mismatch')
      const head = await fetch((await read(row.file_path))!, { headers: { Range: 'bytes=0-63' } })
      // Refuse an origin which ignores Range instead of loading a whole film into the function.
      if (head.status !== 206) { await head.body?.cancel(); throw new Fail(400, 'range_not_supported') }
      if (!validClipHeader(new Uint8Array(await head.arrayBuffer()))) throw new Fail(400, 'invalid_clip')
      let thumb = row.thumbnail_path
      if (thumb && (await db.storage.from(BUCKET).info(thumb)).error) thumb = null
      let fixed: string | null = null
      if (row.replaces) {
        // A corrected version takes the place of the one it corrects; the old one stays as history, out of sight.
        const old = must(await db.from('variants').update({ archived_at: new Date().toISOString() }).eq('id', row.replaces).eq('user_id', userId).select('fix_note').maybeSingle())
        fixed = old?.fix_note ?? null
      }
      must(await db.from('variants').update({ status: 'new', thumbnail_path: thumb, fixed_note: fixed, updated_at: new Date().toISOString() }).eq('id', row.id))
      return json({ id: row.id, status: 'new' })
    }

    if (body?.action === 'cut_begin') {
      const v = cutBegin.parse(body)
      await ownProject(v.projectId)
      // A cut that broke off without saying so must not stay "live" beside the new one.
      must(await db.from('cut_sessions').update({ status: 'stopped', finished_at: new Date().toISOString() }).eq('user_id', userId).eq('project_id', v.projectId).eq('status', 'live').select('id'))
      const row = must(await db.from('cut_sessions').insert({ user_id: userId, project_id: v.projectId, title: v.title }).select('id,started_at').single())!
      return json({ id: row.id, startedAt: row.started_at })
    }

    if (typeof body?.action === 'string' && body.action.startsWith('cut_')) {
      const sessionId = z.uuid().parse(body.sessionId)
      const session = must(await db.from('cut_sessions').select('id,project_id,status,event_count,started_at').eq('id', sessionId).eq('user_id', userId).is('archived_at', null).maybeSingle())
      if (!session) throw new Fail(404, 'not_found')

      if (body.action === 'cut_frame') {
        const v = cutFrame.parse(body)
        return json(await upload(`${userId}/cut-${session.id}/${crypto.randomUUID()}.${thumbTypes[v.contentType]}`))
      }
      if (body.action === 'cut_events') {
        const v = cutEvents.parse(body)
        if (session.status !== 'live') throw new Fail(409, 'session_closed')
        const now = Date.now()
        const clock = Math.max(0, (now - Date.parse(session.started_at)) / 1000)
        const own = `${userId}/cut-${session.id}/`
        const rows = v.events.map((e, i) => {
          // A picture may only come from this session's own folder.
          const paths = [e.data.frame, ...(Array.isArray(e.data.frames) ? e.data.frames : []), ...(Array.isArray(e.data.items) ? e.data.items.map((x) => (x as { frame?: unknown } | null)?.frame) : [])]
          if (paths.some((p) => typeof p === 'string' && !p.startsWith(own))) throw new Fail(400, 'foreign_frame')
          return { session_id: session.id, seq: session.event_count + i + 1, user_id: userId, step: e.step, kind: e.kind, data: e.data, t: e.t ?? clock }
        })
        // The primary key (session, seq) turns a doubled send into a refusal instead of a doubled event.
        const saved = await db.from('cut_events').insert(rows)
        if (saved.error) throw saved.error.code === '23505' ? new Fail(409, 'out_of_order') : saved.error
        const seq = session.event_count + rows.length
        must(await db.from('cut_sessions').update({ event_count: seq, last_at: new Date(now).toISOString() }).eq('id', session.id).select('id'))
        return json({ seq })
      }
      if (body.action === 'cut_end') {
        const v = cutEnd.parse(body)
        if (v.variantId && !must(await db.from('variants').select('id').eq('id', v.variantId).eq('user_id', userId).eq('project_id', session.project_id).maybeSingle())) throw new Fail(404, 'not_found')
        const now = new Date().toISOString()
        must(await db.from('cut_sessions').update({ status: v.status, variant_id: v.variantId ?? null, finished_at: now, last_at: now }).eq('id', session.id).select('id'))
        return json({ id: session.id, status: v.status })
      }
    }

    throw new Fail(400, 'unknown_action')
  } catch (error) {
    if (error instanceof Fail) return json({ error: error.message }, error.status)
    if (error instanceof z.ZodError) return json({ error: 'invalid_request', fields: error.issues.map((i) => i.path.join('.')) }, 400)
    console.error('editor request failed', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'request_failed' }, 500)
  }
})
