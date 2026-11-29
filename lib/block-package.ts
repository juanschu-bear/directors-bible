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
  const { data: refs, error: re } = await supabase.from('shot_references').select('shot_id,asset_views(image,view,deleted_at,assets(name,kind,deleted_at))').in('shot_id', ids)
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
      for (const s of mine) {
        if (!s.stillPath) { missing.push(s.no); continue }
        archive.append(await load(s.stillPath), { name: `${dir}Shot_${two(s.no)}.${ext(s.stillPath)}` })
      }
      const seen = new Set<string>()
      for (const r of refs.filter((x) => mine.some((s) => s.id === x.shot_id))) {
        const v = r.asset_views
        if (!v?.image || v.deleted_at || v.assets?.deleted_at || v.assets?.kind !== 'character' || seen.has(v.image)) continue
        seen.add(v.image)
        archive.append(await load(v.image), { name: `${dir}Figuren/${safe(v.assets.name)}_${safe(v.view)}.${ext(v.image)}` })
      }
      const plan = planBlocks(shots, [[b.shot_from, b.shot_to]])[0]
      if (plan) archive.append(blockPrompt(plan, 'Aspect ratio: 16:9.', shots.length), { name: `${dir}Prompt.txt` })
      if (missing.length) archive.append(`Shots ohne freigegebenes Bild, sie fehlen in diesem Ordner: ${missing.join(', ')}\n`, { name: `${dir}FEHLT.txt` })
    }
    await archive.finalize()
  }
  void fill().catch(() => out.destroy(new Error('package_failed')))
  return Readable.toWeb(out) as ReadableStream<Uint8Array>
}
