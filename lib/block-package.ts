import 'server-only'
import { ZipArchive } from 'archiver'
import { PassThrough, Readable } from 'node:stream'
import { requireUser } from './auth'
import { filmSettings, getProjectId } from './projects'
import { listShots } from './shots'
import { planBlocks, blockPrompt, masterPrompt } from './blocks'
import sharp from 'sharp'
import { filmPlan } from './film-plan'

const safe = (s: string) => s.replace(/ß/g, 'ss').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'x'
const ext = (path: string) => path.split('.').at(-1)?.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png'
const two = (n: number) => String(n).padStart(2, '0')
// The hand-over text is written for an agent that gets pasted text and nameless images, whatever video model it runs.
const head = (no: number, blocks: number, shotCount: number, from: number, to: number, images: number) => `You are the director, shot interpreter and continuity supervisor for this AI film production.

WHAT YOU GET IN THIS MESSAGE
1. The shot planner excerpt for one block of the film, as text further down. Nothing is attached as a document.
2. ${images} uploaded ${images === 1 ? 'image' : 'images'}: the approved frame of each shot and, where people appear, one character sheet per person. The list at the end says what each image is.

WHERE THIS BLOCK SITS
This is Block ${no} of ${blocks}: Shots ${from} to ${to} of ${shotCount}. The blocks are generated one by one and assembled in this order at the end, so this block has to feel like part of the same film as the blocks before and after it.

WHO WINS WHEN TEXT AND IMAGE DISAGREE
The approved shot frame decides how a shot looks: framing, distance, place, number of people, place settings, props and light. The shot planner decides what happens: action, camera movement, duration, order and dialogue. If the planner text describes a view differently from the approved frame, follow the frame and adapt the camera movement to it. Do not ask for another frame.

YOUR JOB
- Read the shot planner rows and understand how the shots relate to each other.
- Match each uploaded image to its shot by what it shows.
- Keep people, wardrobe, architecture, furniture, place, light and positions exactly as in the approved shot frames.
- Turn the rows into one generation prompt for the video model selected in this project.

HOW IT HAS TO FEEL
- A film, not a slideshow. If a frame taken half a second later looks almost the same, the shot has failed.
- Every camera move gets a distance and a time in your prompt, for example "dolly 10 feet along the table in 2.5 seconds" or "push in 2 feet in 1.5 seconds". Where the planner says "slow", read it as smooth and controlled, never as near standstill. The picture must change visibly over the length of every shot.
- Every shot starts already at full movement and ends still moving. No ease-in, no ease-out, no held frames.
- Cut on movement: a shot ends in the middle of an action and the next one begins already in motion. Where two shots follow each other, keep the direction and speed of the camera across the cut so it feels like one continuous move.
- Depth and life inside the frame: foreground elements pass close to the lens, light flares from the sun, wind moves fabric, hair and leaves, glints move on water and glass.
- People move naturally and at real speed. Strong camera movement never means exaggerated acting.
- Sound drives the cuts: the sound of the next shot starts slightly before the cut, a swell of wind or a wave may land on it, and the ambience of the place stays continuous and consistent across all shots.
- Light, colour and grain stay identical across the shots.

DO NOT
- Do not generate still images, concept frames or new reference images. Use only the uploaded images.
- Do not redesign the scene, the architecture or the wardrobe.
- Do not add shots, characters, dialogue or music that the planner does not give.

BEFORE YOU GENERATE
Show the final prompt and which image you use for which shot, then wait for approval. Do not spend credits before that.
`


/**
 * The hand-over folder for the video agent: per block the approved shot images in film order,
 * the images of the figures that appear, and the prompt as a text file. One block or all of them.
 */
export async function blockPackage(blockId?: string, projectId?: string) {
  const { supabase } = await requireUser()
  const pid = await getProjectId(projectId)
  const project = await filmSettings(pid)
  let q = supabase.from('video_blocks').select('id,position,shot_from,shot_to').eq('project_id', pid).is('archived_at', null).order('position')
  if (blockId) q = q.eq('id', blockId)
  const { data: blocks, error } = await q
  if (error) throw error
  if (!blocks.length) throw new Error('block_not_found')
  const { data: all, error: ae } = await supabase.from('video_blocks').select('id').eq('project_id', pid).is('archived_at', null).order('position')
  if (ae) throw ae
  const shots = await listShots(pid)
  const ids = shots.map((s) => s.id)
  const { data: refs, error: re } = await supabase.from('shot_references').select('shot_id,original_label,asset_views(asset_id,image,view,deleted_at,assets(name,kind,deleted_at))').in('shot_id', ids)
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
  // One sheet per figure: all its views side by side in 1 image. The agent gets every angle, and the figure still counts as 1 image.
  const sheets = new Map<string, Buffer | null>()
  const order = ['front', 'side', 'back', 'full body', 'face close-up', '3-panel sheet']
  const sheet = async (assetId: string) => {
    if (sheets.has(assetId)) return sheets.get(assetId) ?? null
    const { data: views, error: ve } = await supabase.from('asset_views').select('view,image').eq('asset_id', assetId).is('deleted_at', null).not('image', 'is', null)
    if (ve) throw ve
    const list = views.filter((v) => v.image).sort((a, b) => (order.indexOf(a.view) + 99) % 99 - (order.indexOf(b.view) + 99) % 99)
    if (list.length < 2) { sheets.set(assetId, null); return null }
    const H = 1200, gap = 24
    const tiles = [] as { input: Buffer; width: number }[]
    for (const v of list) {
      const img = await sharp(await load(v.image as string), { limitInputPixels: 100_000_000 }).rotate().resize({ height: H, withoutEnlargement: false }).png().toBuffer({ resolveWithObject: true })
      tiles.push({ input: img.data, width: img.info.width })
    }
    const W = tiles.reduce((n, t) => n + t.width, 0) + gap * (tiles.length + 1)
    let x = gap
    const out = await sharp({ create: { width: W, height: H + gap * 2, channels: 3, background: { r: 214, g: 214, b: 214 } } })
      .composite(tiles.map((t) => { const left = x; x += t.width + gap; return { input: t.input, left, top: gap } })).jpeg({ quality: 92 }).toBuffer()
    sheets.set(assetId, out)
    return out
  }
  const added = new Set<string>(), gaps: number[] = []
  const plan0 = blockId ? '' : await filmPlan(pid)
  const fill = async () => {
    for (const b of blocks) {
      const no = all.findIndex((x) => x.id === b.id) + 1
      const label = `Block_${two(no)}_Shots_${two(b.shot_from)}-${two(b.shot_to)}`
      // 1 block: its own folder. All blocks: flat folders, so every image of the film can be dragged into the agent in one go.
      const flat = !blockId
      const dir = flat ? '' : `${label}/`
      const mine = shots.filter((s) => s.no >= b.shot_from && s.no <= b.shot_to)
      const missing: number[] = []
      const files: string[] = []
      const who = new Map<number, string[]>()
      for (const s of mine) {
        if (!s.stillPath) { missing.push(s.no); continue }
        const file = `Shot_${two(s.no)}.${ext(s.stillPath)}`
        files.push(`- Approved frame of Shot ${s.no} (file ${file}). Recognise it by its content: ${s.desc} This is exactly how Shot ${s.no} looks: framing, place, light, people and wardrobe.`)
        archive.append(await load(s.stillPath), { name: flat ? `Shots/${file}` : `${dir}${file}` })
      }
      const seen = new Set<string>()
      for (const r of refs.filter((x) => mine.some((s) => s.id === x.shot_id))) {
        const v = r.asset_views
        const sn = mine.find((x) => x.id === r.shot_id)?.no
        if (sn && v?.assets?.kind === 'character' && v.image && !v.deleted_at && !v.assets.deleted_at) who.set(sn, [...(who.get(sn) ?? []), r.original_label])
        if (!v?.image || v.deleted_at || v.assets?.deleted_at || v.assets?.kind !== 'character' || seen.has(v.asset_id)) continue
        seen.add(v.asset_id)
        const all = await sheet(v.asset_id)
        const file = all ? `Figuren/${safe(v.assets.name)}_alle_Ansichten.jpg` : `Figuren/${safe(v.assets.name)}_${safe(v.view)}.${ext(v.image)}`
        files.push(`- Character reference "${r.original_label}", ${v.assets.name} (file ${file}). Recognise it by its content: ${all ? 'the same single person shown several times side by side on a plain grey background, from the front, the side, the back, full body and as a close-up of the face. It is 1 person, not a group' : 'one person alone on a plain studio background'}. Use it for the identity of this person from every angle: face, hair, age and body build.`)
        if (!flat || !added.has(file)) { added.add(file); archive.append(all ?? await load(v.image), { name: `${dir}${file}` }) }
      }
      const plan = planBlocks(shots, [[b.shot_from, b.shot_to]])[0]
      // The planner rows name references by their old labels. This list tells the agent which uploaded file is which.
      const guide = files.length ? `\n\nUPLOADED IMAGES AND WHAT EACH ONE IS\nThe images reach you without file names, so identify each one by what it shows.\n${files.join('\n')}\n\nRULES FOR THESE IMAGES\n- Images that show scenery are approved shot frames. Images of one person on a plain studio background are character references.\n- When a character reference and a shot frame disagree about clothing, the shot frame and the shot planner win. The character reference is for the face, hair, age and body build only.\n- Earlier reference names such as Pic_1 or Boat are not in use. Do not ask for them. Every place, prop and vehicle is taken from the shot frames.\n` : ''
      if (plan) {
        // The planner rows name references by labels the agent cannot see. Each row gets a line that points at what was really uploaded.
        const rows = [...mine]
        const text = (head(no, all.length, shots.length, b.shot_from, b.shot_to, files.length) + blockPrompt(plan, `Aspect ratio: ${project.aspect_ratio}.`, shots.length, project).slice(masterPrompt.text.length).replace('ATTACHED SHOT PLANNER EXCERPT', 'SHOT PLANNER EXCERPT').replace(/^- All lanterns stay unlit.*\n/m, '').replace(/^- Keep every character's wardrobe exactly as in the references.*\n/m, "- Keep every person's wardrobe exactly as in the approved shot frames. Do not change clothing.\n")).replace(/^Reference images: .*$/gm, () => {
          const x = rows.shift()
          if (!x) return 'Reference images: see the list of uploaded images'
          const people = who.get(x.no) ?? []
          return `Reference images: ${x.stillPath ? `the approved frame of Shot ${x.no}` : 'no frame uploaded, build it from the neighbouring frames'}${people.length ? `; character references: ${people.join(', ')}` : ''}`
        }).replace(/^- A reference marked "\(to create\)".*\n/m, '').replace(/^- No attached image is a starting frame.*\n/m, '- The approved frame of a shot is its look and may serve as its starting frame.\n')
        // Approved voice tracks travel with the block, so the line is spoken in the voice that was chosen for the figure.
        const speaking = mine.filter((x) => (x.vo ?? '').trim())
        let sound = ''
        if (speaking.length) {
          const { data: takes, error: te } = await supabase.from('tries').select('shot_id,file_path,created_at').in('shot_id', speaking.map((x) => x.id)).eq('kind', 'voice').eq('decision', 'approved').order('created_at', { ascending: false })
          if (te) throw te
          const lines: string[] = []
          for (const x of speaking) {
            const take = takes.find((t) => t.shot_id === x.id && t.file_path)
            if (take?.file_path) {
              const file = `Ton/Shot_${two(x.no)}${x.no === 31 ? '_Voiceover' : ''}.${ext(take.file_path)}`
              archive.append(await load(take.file_path), { name: `${dir}${file}` })
              lines.push(x.no === 31 ? `- Voice-over for Shot ${x.no} (file ${file}). It is the recording of this exact line: ${x.vo}. Nobody speaks it on camera and no lips move. Do not feed it into the video generation. Lay it over the picture of Shot ${x.no} when the film is assembled.` : `- Audio track for Shot ${x.no} (file ${file}). It is the recording of this exact line: ${x.vo}. Upload it as audio for the generation. The character speaks this recording on camera with synchronized lips, at the moment the planner gives. Nobody else speaks. It is speech, not music.`)
            } else if (x.no !== 31) lines.push(`- Shot ${x.no} has a spoken line but no audio track is uploaded. Let the video model voice it: ${x.vo}`)
          }
          sound = lines.length ? `\n\nUPLOADED AUDIO\n${lines.join('\n')}\n` : ''
        }
        archive.append(text + guide + sound, { name: flat ? `Prompts/Prompt_${label}.txt` : `${dir}Prompt_${label}.txt` })
      }
      if (missing.length && !flat) archive.append(`Shots ohne freigegebenes Bild, sie fehlen in diesem Ordner: ${missing.join(', ')}\n`, { name: `${dir}FEHLT.txt` })
      if (flat) gaps.push(...missing)
    }
    if (!blockId) {
      const {data:narration,error:ne}=await supabase.from('narration_lines').select('position,shot_from,shot_to,tries(kind,decision,file_path)').eq('project_id',pid).order('position');if(ne)throw ne
      for(const n of narration){const take=n.tries.find(t=>t.kind==='narration'&&t.decision==='approved');if(take)archive.append(await load(take.file_path),{name:`Ton/Erzaehlung_${two(n.position)}_Shots_${two(n.shot_from)}-${two(n.shot_to)}.${ext(take.file_path)}`})}
      archive.append(plan0, { name: 'Gesamtplan.txt' })
      archive.append(`SO GEHST DU VOR\n\n1. Gesamtplan.txt öffnen, den ganzen Text in Buzzy einfügen.\n2. Alle Bilder aus dem Ordner "Shots" hochladen. Sie heißen Shot_01 bis Shot_${two(shots.length)}, das ist die Reihenfolge im Film.\n3. Alle Bilder aus dem Ordner "Figuren" hochladen. Jedes Blatt zeigt 1 Person mehrfach nebeneinander.\n4. Buzzy plant zuerst und zeigt dir eine Tabelle. Erst danach wird erzeugt.\n5. Im Ordner "Prompts" liegt für jeden Block der genaue Text mit der Zuordnung der Bilder. Den Ordner "Prompts" lädst du nicht hoch, er ist deine Reserve.\nErzählaufnahmen heißen Ton/Erzaehlung_NN_Shots_AA-BB und werden erst beim Zusammenschneiden über diese Shots gelegt; Sprechsätze im Bild haben Vorrang.\n6. Im Ordner "Ton" liegen die freigegebenen Sprachaufnahmen. Buzzy nimmt im Chat keine Tondateien an: Auf der Video-Seite unter "Stimmen" kopiert der Knopf "Ton-Links für Buzzy kopieren" den fertigen Text mit den Links.\n${gaps.length ? `\nACHTUNG: Für diese Shots gibt es noch kein freigegebenes Bild, sie fehlen im Ordner "Shots": ${gaps.join(', ')}\n` : ''}`, { name: 'LIES_MICH.txt' })
    }
    await archive.finalize()
  }
  void fill().catch(() => out.destroy(new Error('package_failed')))
  const first = blocks[0]
  const name = blockId ? `Buzzy_Block_${two(all.findIndex((x) => x.id === first.id) + 1)}_Shots_${two(first.shot_from)}-${two(first.shot_to)}` : 'Buzzy_alle_Blocks'
  return { stream: Readable.toWeb(out) as ReadableStream<Uint8Array>, name }
}
