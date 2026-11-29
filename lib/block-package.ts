import 'server-only'
import { ZipArchive } from 'archiver'
import { PassThrough, Readable } from 'node:stream'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { listShots } from './shots'
import { planBlocks, blockPrompt } from './blocks'

const safe = (s: string) => s.normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'x'
const ext = (path: string) => path.split('.').at(-1)?.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png'
const two = (n: number) => String(n).padStart(2, '0')

/**
 * The hand-over folder for the video agent: per block the approved shot images in film order,
 * the images of the figures that appear, and the prompt as a text file. One block or all of them.
 */
export async function blockPackage(blockId?: string, projectId?: string) {
  const { supabase } = await requireUser()
  const pid = await getProjectId(projectId)
  let q = supabase.from('video_blocks').select('id,position,shot_from,shot_to').eq('project_id', pid).is('archived_at', null).order('position')
  if (blockId) q = q.eq('id', blockId)
  const { data: blocks, error } = await q
  if (error) throw error
  if (!blocks.length) throw new Error('block_not_found')
  const { data: all, error: ae } = await supabase.from('video_blocks').select('id').eq('project_id', pid).is('archived_at', null).order('position')
  if (ae) throw ae
  const shots = await listShots(pid)
  const ids = shots.map((s) => s.id)
  const { data: refs, error: re } = await supabase.from('shot_references').select('shot_id,original_label,asset_views(image,view,deleted_at,assets(name,kind,deleted_at))').in('shot_id', ids)
  if (re) throw re

  const archive = new ZipArchive({ zlib: { level: 1 } })
  // Streamed: all blocks together are well over 100 MB, so nothing is collected in memory first.
  const out = new PassThrough()
  archive.on('error', () => out.destroy(new Error('package_failed')))
  out.on('error', () => {})
  archive.pipe(out)
  const load = async (path: string) => {
    const { data, error: de } = await supabase.storage.from('production-media').download(path)
    if (de) throw de
    return Buffer.from(await data.arrayBuffer())
  }
  const fill = async () => {
    for (const b of blocks) {
      const no = all.findIndex((x) => x.id === b.id) + 1
      const dir = blocks.length > 1 || !blockId ? `Block_${two(no)}_Shots_${two(b.shot_from)}-${two(b.shot_to)}/` : ''
      const mine = shots.filter((s) => s.no >= b.shot_from && s.no <= b.shot_to)
      const missing: number[] = []
      const files: string[] = []
      const who = new Map<number, string[]>()
      for (const s of mine) {
        if (!s.stillPath) { missing.push(s.no); continue }
        const file = `Shot_${two(s.no)}.${ext(s.stillPath)}`
        files.push(`- Approved frame of Shot ${s.no} (file ${file}). Recognise it by its content: ${s.desc} This is exactly how Shot ${s.no} looks: framing, place, light, people and wardrobe.`)
        archive.append(await load(s.stillPath), { name: `${dir}${file}` })
      }
      const seen = new Set<string>()
      for (const r of refs.filter((x) => mine.some((s) => s.id === x.shot_id))) {
        const v = r.asset_views
        const sn = mine.find((x) => x.id === r.shot_id)?.no
        if (sn && v?.assets?.kind === 'character' && v.image && !v.deleted_at && !v.assets.deleted_at) who.set(sn, [...(who.get(sn) ?? []), r.original_label])
        if (!v?.image || v.deleted_at || v.assets?.deleted_at || v.assets?.kind !== 'character' || seen.has(v.image)) continue
        seen.add(v.image)
        const file = `Figuren/${safe(v.assets.name)}_${safe(v.view)}.${ext(v.image)}`
        files.push(`- Character reference "${r.original_label}", ${v.assets.name} (file ${file}). Recognise it by its content: one person alone on a plain studio background. Use it for the identity of this person: face, hair, age and body build.`)
        archive.append(await load(v.image), { name: `${dir}${file}` })
      }
      const plan = planBlocks(shots, [[b.shot_from, b.shot_to]])[0]
      // The planner rows name references by their old labels. This list tells the agent which uploaded file is which.
      const guide = files.length ? `\n\nUPLOADED IMAGES AND WHAT EACH ONE IS\nThe images reach you without file names, so identify each one by what it shows.\n${files.join('\n')}\n\nRULES FOR THESE IMAGES\n- Images that show scenery are approved shot frames. Images of one person on a plain studio background are character references.\n- When a character reference and a shot frame disagree about clothing, the shot frame and the shot planner win. The character reference is for the face, hair, age and body build only.\n- Earlier reference names such as Pic_1 or Boat are not in use. Do not ask for them. Every place, prop and vehicle is taken from the shot frames.\n` : ''
      if (plan) {
        // The planner rows name references by labels the agent cannot see. Each row gets a line that points at what was really uploaded.
        const rows = [...mine]
        const text = blockPrompt(plan, 'Aspect ratio: 16:9.', shots.length).replace(/^Reference images: .*$/gm, () => {
          const x = rows.shift()
          if (!x) return 'Reference images: see the list of uploaded images'
          const people = who.get(x.no) ?? []
          return `Reference images: ${x.stillPath ? `the approved frame of Shot ${x.no}` : 'no frame uploaded, build it from the neighbouring frames'}${people.length ? `; character references: ${people.join(', ')}` : ''}`
        }).replace(/^- A reference marked "\(to create\)".*\n/m, '').replace(/^- No attached image is a starting frame.*\n/m, '- The approved frame of a shot is its look and may serve as its starting frame.\n')
        archive.append(text + guide, { name: `${dir}Prompt.txt` })
      }
      if (missing.length) archive.append(`Shots ohne freigegebenes Bild, sie fehlen in diesem Ordner: ${missing.join(', ')}\n`, { name: `${dir}FEHLT.txt` })
    }
    await archive.finalize()
  }
  void fill().catch(() => out.destroy(new Error('package_failed')))
  return Readable.toWeb(out) as ReadableStream<Uint8Array>
}
