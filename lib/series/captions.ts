import type { Word } from '../moments/shared'

/**
 * Captions burned into a clip, written as an ASS script for libass (the subtitles filter of ffmpeg).
 * 12 house styles, the drawer "Schrift, die mitspielt" of the toolbox. Each carries the spoken words in time and puts the clip's title on a board for the first seconds.
 * Pure, so it is tested without rendering.
 */
export const CAPTION_STYLES = ['headline', 'board', 'cinema', 'single', 'glow', 'pop', 'type', 'split', 'quote', 'number', 'quiet', 'marker', 'run'] as const
export type CaptionStyle = (typeof CAPTION_STYLES)[number]
/** How long the title board stands at the start of a clip with captions. */
export const TITLE_SECONDS = 3.2
/**
 * mute: stretches of the video whose words stand in the picture as a word block; the running word leaves them out. A stretch with a tag
 * keeps its words, named with the tag: the render takes them out once the block line really stands, and keeps them where it doesn't.
 */
export type CaptionInput = { width: number; height: number; duration: number; words: Word[]; style: CaptionStyle; title: string; progress?: boolean; mute?: { from: number; to: number; tag?: string }[] }

/**
 * What each style is good for, so the system can suggest it: how loud it is (1 calm, 3 loud), its tone, and the kinds of moment it carries best.
 * The kinds are the moment kinds of a clip reading.
 */
export const CAPTION_INFO: Record<CaptionStyle, { energy: 1 | 2 | 3; tone: ('direct' | 'serious' | 'elegant' | 'playful')[]; kinds: string[] }> = {
  headline: { energy: 3, tone: ['direct'], kinds: ['hook', 'punch'] },
  board: { energy: 2, tone: ['direct', 'serious'], kinds: ['contrast', 'question'] },
  cinema: { energy: 1, tone: ['elegant'], kinds: ['story'] },
  single: { energy: 3, tone: ['direct'], kinds: ['hook', 'peak'] },
  glow: { energy: 3, tone: ['direct', 'playful'], kinds: ['punch', 'peak'] },
  pop: { energy: 2, tone: ['playful'], kinds: ['question', 'hook'] },
  type: { energy: 1, tone: ['serious', 'elegant'], kinds: ['story', 'contrast'] },
  split: { energy: 3, tone: ['direct'], kinds: ['contrast', 'punch'] },
  quote: { energy: 1, tone: ['elegant'], kinds: ['story'] },
  number: { energy: 2, tone: ['direct'], kinds: ['number'] },
  quiet: { energy: 1, tone: ['serious'], kinds: ['story', 'contrast'] },
  marker: { energy: 2, tone: ['playful'], kinds: ['question', 'punch'] },
  run: { energy: 2, tone: ['elegant', 'direct'], kinds: ['story', 'hook'] },
}

/** The font family names inside the bundled font files (renamed copies under the SIL Open Font License). */
export const FONTS = { headline: 'DOS Headline', board: 'DOS Board', cinema: 'DOS Cinema', quote: 'DOS Quote', type: 'DOS Type', run: 'DOS Run' } as const

// ASS colours are &HAABBGGRR, alpha 00 is opaque.
const WHITE = '&H00FFFFFF', INK = '&H00141010', BRASS = '&H004EC1F2', CORAL = '&H006E7BF2', MINT = '&H00C2E350', VIOLET = '&H00FA8BA7', LEMON = '&H0000E6FF', SHADE = '&H64000000', BOX = '&H28101010'
const ms = (s: number) => Math.max(0, Math.round(s * 1000))
const stamp = (s: number) => {
  const cs = Math.max(0, Math.round(s * 100))
  const h = Math.floor(cs / 360000), m = Math.floor((cs % 360000) / 6000), sec = Math.floor((cs % 6000) / 100)
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}
/** Braces and backslashes would be read as override tags. */
const clean = (s: string) => s.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim()
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, '')
const strip = (s: string) => clean(s).replace(/[,.;:!?…]+$/, '')

/** The 1 word of a line worth lifting: a number first, otherwise a word that also stands in the title, otherwise the longest word of 8 letters or more. */
export function keyword(line: Word[], title: string): number {
  const inTitle = new Set(title.split(/\s+/).map(bare).filter((w) => w.length >= 5))
  const number = line.findIndex((w) => /\d/.test(w.w))
  if (number >= 0) return number
  const titled = line.findIndex((w) => inTitle.has(bare(w.w)))
  if (titled >= 0) return titled
  let best = -1
  line.forEach((w, i) => { const n = bare(w.w).length; if (n >= 8 && (best < 0 || n > bare(line[best].w).length)) best = i })
  return best
}

/** Words grouped into the lines shown 1 after the other: a new line after a pause, after a sentence, or when it is full. */
export function lines(words: Word[], maxWords: number, maxChars: number) {
  const out: Word[][] = []
  for (const w of words) {
    const last = out.at(-1)
    const prev = last?.at(-1)
    const chars = last ? last.reduce((n, x) => n + x.w.length + 1, 0) + w.w.length : 0
    if (last && prev && w.t - prev.e < 0.5 && !/[.?!…:;]$/.test(prev.w) && last.length < maxWords && chars <= maxChars) last.push(w)
    else out.push([w])
  }
  return out
}

export function buildAss(o: CaptionInput): string {
  const { width: W, height: H } = o
  const u = Math.min(W, H) / 1080 // 1 unit of size, the same on every format
  const tall = H > W
  const r = (n: number) => Math.round(n * u)
  const style = (name: string, font: string, size: number, c1: string, c3: string, c4: string, spacing: number, border: number, outline: number, shadow: number, align: number, ml: number, mr: number, mv: number) =>
    `Style: ${name},${font},${r(size)},${c1},${c1},${c3},${c4},0,0,0,0,100,100,${spacing},0,${border},${(outline * u).toFixed(1)},${(shadow * u).toFixed(1)},${align},${r(ml)},${r(mr)},${Math.round(mv)},1`
  const styles = [
    style('Head', FONTS.headline, 128, WHITE, INK, SHADE, 1, 1, 7, 3, 2, 70, 70, H * (tall ? 0.27 : 0.12)),
    style('Board', FONTS.board, 64, WHITE, BOX, SHADE, 0, 3, 18, 0, 2, 90, 90, H * (tall ? 0.24 : 0.1)),
    style('Cine', FONTS.cinema, 66, WHITE, INK, SHADE, 0.5, 1, 2.5, 2, 2, 110, 110, H * (tall ? 0.16 : 0.08)),
    style('One', FONTS.headline, 190, WHITE, INK, SHADE, 2, 1, 9, 4, 5, 60, 60, 0),
    style('Glow', FONTS.board, 88, WHITE, INK, SHADE, 0, 1, 6, 3, 2, 70, 70, H * (tall ? 0.25 : 0.12)),
    style('Pop', FONTS.cinema, 82, WHITE, INK, SHADE, 0, 1, 5, 3, 2, 80, 80, H * (tall ? 0.24 : 0.12)),
    style('Type', FONTS.type, 66, '&H00EDEDED', '&H30101010', '&H00000000', 0, 3, 18, 0, 1, 90, 90, H * (tall ? 0.2 : 0.1)),
    style('Split', FONTS.cinema, 54, WHITE, INK, SHADE, 4, 1, 3, 2, 5, 60, 60, 0),
    style('Quote', FONTS.quote, 92, WHITE, INK, '&H90000000', 0, 1, 0, 5, 8, 110, 110, 0),
    style('Small', FONTS.cinema, 60, WHITE, INK, SHADE, 0, 1, 4, 2, 2, 90, 90, H * (tall ? 0.2 : 0.1)),
    style('Count', FONTS.headline, tall ? 330 : 260, BRASS, INK, SHADE, 0, 1, 10, 5, 5, 0, 0, 0),
    style('Quiet', FONTS.cinema, 52, WHITE, INK, '&H80000000', 0, 1, 0, 2.5, 2, 120, 120, H * (tall ? 0.12 : 0.07)),
    style('Mark', FONTS.board, 76, INK, WHITE, '&H00000000', 0, 3, 16, 0, 2, 80, 80, H * (tall ? 0.27 : 0.12)),
    style('Run', FONTS.run, 204, WHITE, INK, '&H00000000', 0, 1, 0, 0, 5, 40, 40, 0),
    style('Title', FONTS.board, 76, INK, BRASS, '&H00000000', 0, 3, 22, 0, 8, 90, 90, H * (tall ? 0.11 : 0.07)),
    `Style: Bar,${FONTS.board},20,${BRASS},${BRASS},&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
  ]
  const events: string[] = []
  const add = (s: string, from: number, to: number, text: string, layer = 0, name = '') => { if (to - from > 0.03) events.push(`Dialogue: ${layer},${stamp(from)},${stamp(to)},${s},${name},0,0,0,,${text}`) }
  const words = o.words.filter((w) => clean(w.w) && w.e > 0 && w.t < o.duration)
  const calm = o.style === 'cinema' || o.style === 'quote' || o.style === 'quiet' || o.style === 'run'

  // The title on a board for the first seconds: the reason to keep watching, before the first word has landed.
  const title = clean(o.title)
  if (title) add('Title', 0, Math.min(TITLE_SECONDS, o.duration), `{\\q0\\fad(140,220)\\fscx92\\fscy92\\t(0,160,\\fscx100\\fscy100)}${calm ? title : title.toUpperCase()}`)

  const end = (group: Word[][], i: number) => Math.min(o.duration, i + 1 < group.length ? group[i + 1][0].t : group[i].at(-1)!.e + 0.5)
  /** The word to lift, and when a line has none, its longest word. */
  const lift = (line: Word[]) => { const k = keyword(line, o.title); if (k >= 0) return k; let best = 0; line.forEach((w, i) => { if (bare(w.w).length > bare(line[best].w).length) best = i }); return best }
  /** When the word stops being the one spoken: when the next starts, so no gap flickers. */
  const until = (line: Word[], j: number, from: number) => ms((j + 1 < line.length ? line[j + 1].t : line[j].e + 0.15) - from)

  if (o.style === 'single') {
    // 1 word at a time, punched in: the fastest rhythm, for short clips.
    words.forEach((w, i) => {
      const to = Math.min(o.duration, i + 1 < words.length ? Math.min(words[i + 1].t, w.e + 0.6) : w.e + 0.5)
      const hot = /\d/.test(w.w) || bare(w.w).length >= 8
      add('One', w.t, to, `{\\fscx72\\fscy72\\t(0,70,\\fscx112\\fscy112)\\t(70,150,\\fscx100\\fscy100)${hot ? `\\1c${BRASS}` : ''}}${strip(w.w).toUpperCase()}`)
    })
  } else if (o.style === 'headline' || o.style === 'board' || o.style === 'cinema') {
    const spec = o.style === 'headline' ? { n: 3, c: 18, s: 'Head', on: BRASS, upper: true } : o.style === 'board' ? { n: 5, c: 26, s: 'Board', on: CORAL, upper: false } : { n: 6, c: 30, s: 'Cine', on: BRASS, upper: false }
    const group = lines(words, spec.n, spec.c)
    group.forEach((line, i) => {
      const from = line[0].t, to = end(group, i)
      const key = keyword(line, o.title)
      const text = line.map((w, j) => {
        const big = j === key && o.style !== 'cinema'
        const base = big ? 122 : 100
        const t0 = ms(w.t - from), t1 = ms(w.e - from)
        const enter = o.style === 'cinema' ? '' : `\\fscx${Math.round(base * 0.86)}\\fscy${Math.round(base * 0.86)}\\t(0,110,\\fscx${base}\\fscy${base})`
        // The word being spoken lights up while it is spoken; the key word keeps its colour.
        const colour = big ? `\\1c${spec.on}` : `\\1c${WHITE}\\t(${t0},${t0 + 1},\\1c${spec.on})\\t(${t1},${t1 + 1},\\1c${WHITE})`
        const word = spec.upper ? clean(w.w).toUpperCase() : clean(w.w)
        return `{${enter}${o.style === 'cinema' && j === key ? '\\i1' : ''}${colour}}${word}${o.style === 'cinema' && j === key ? '{\\i0}' : ''}`
      }).join(' ')
      add(spec.s, from, to, `{\\fad(${o.style === 'cinema' ? 160 : 50},${o.style === 'cinema' ? 160 : 40})}${text}`)
    })
  } else if (o.style === 'glow') {
    // The spoken word sits on a coloured blob: the eye always knows where the voice is.
    const group = lines(words, 3, 15)
    group.forEach((line, i) => {
      const from = line[0].t
      const text = line.map((w, j) => {
        const t0 = ms(w.t - from), t1 = until(line, j, from)
        return `{\\1c${WHITE}\\3c${INK}\\bord${(6 * u).toFixed(1)}\\t(${t0},${t0 + 40},\\1c${INK}\\3c${MINT}\\bord${(20 * u).toFixed(1)})\\t(${t1},${t1 + 60},\\1c${WHITE}\\3c${INK}\\bord${(6 * u).toFixed(1)})}${strip(w.w).toUpperCase()}`
      }).join(' ')
      add('Glow', from, end(group, i), `{\\q0\\fad(60,40)}${text}`)
    })
  } else if (o.style === 'pop') {
    // Words appear exactly when they are spoken and bounce in; the line builds up.
    const group = lines(words, 4, 20)
    group.forEach((line, i) => {
      const from = line[0].t, k = lift(line)
      const text = line.map((w, j) => {
        const t0 = ms(w.t - from)
        return `{\\alpha&HFF&\\fscx40\\fscy40\\1c${j === k ? CORAL : WHITE}\\t(${t0},${t0 + 1},\\alpha&H00&)\\t(${t0},${t0 + 90},\\fscx116\\fscy116)\\t(${t0 + 90},${t0 + 180},\\fscx100\\fscy100)}${strip(w.w)}`
      }).join(' ')
      add('Pop', from, end(group, i), `{\\q0\\fad(0,60)}${text}`)
    })
  } else if (o.style === 'type') {
    // A typewriter on a dark strip: letters land as the words are spoken.
    const group = lines(words, 5, 24)
    group.forEach((line, i) => {
      const from = line[0].t
      const text = line.map((w, j) => {
        const chars = [...clean(w.w)]
        const span = Math.min(Math.max(w.e - w.t, 0.12), 0.5)
        const body = chars.map((c, n) => { const tc = ms(w.t - from + (span * n) / chars.length); return `{\\alpha&HFF&\\t(${tc},${tc + 1},\\alpha&H00&)}${c}` }).join('')
        // The space before a word lands with its first letter, so the strip grows with the text.
        return (j ? `{\\alpha&HFF&\\t(${ms(w.t - from)},${ms(w.t - from) + 1},\\alpha&H00&)} ` : '') + body
      }).join('')
      add('Type', from, end(group, i), `{\\q0\\fad(0,80)}${text}`)
    })
  } else if (o.style === 'split') {
    // 1 word huge, the rest small around it: hierarchy like on a poster.
    const group = lines(words, 6, 34)
    group.forEach((line, i) => {
      const from = line[0].t, k = lift(line)
      const big = strip(line[k].w).toUpperCase()
      const size = Math.min(210, Math.floor((W - 140 * u) / (Math.max(big.length, 3) * 0.52 * u)))
      const small = (ws: Word[]) => ws.map((w) => strip(w.w).toUpperCase()).join(' ')
      const before = small(line.slice(0, k)), after = small(line.slice(k + 1))
      const t0 = ms(line[k].t - from)
      const keyPart = `{\\fn${FONTS.headline}\\fs${r(size)}\\fsp0\\1c${VIOLET}\\bord${(8 * u).toFixed(1)}\\alpha&H60&\\fscx88\\fscy88\\t(${t0},${t0 + 140},\\alpha&H00&\\fscx100\\fscy100)}${big}`
      const text = [before && `{\\fn${FONTS.cinema}\\fs${r(54)}\\1c${WHITE}}${before}`, keyPart, after && `{\\fn${FONTS.cinema}\\fs${r(54)}\\fsp${(4 * u).toFixed(1)}\\1c${WHITE}\\bord${(3 * u).toFixed(1)}\\alpha&H00&\\fscx100\\fscy100}${after}`].filter(Boolean).join('\\N')
      add('Split', from, end(group, i), `{\\q0\\an5\\pos(${W / 2},${Math.round(H * (tall ? 0.64 : 0.6))})\\fad(80,60)}${text}`)
    })
  } else if (o.style === 'quote') {
    // An elegant serif quote for stories: the sentence stays, every spoken word brightens.
    const group = lines(words, 9, 48)
    group.forEach((line, i) => {
      const from = line[0].t, to = end(group, i)
      const text = line.map((w) => { const t0 = ms(w.t - from); return `{\\alpha&H60&\\t(${t0},${t0 + 140},\\alpha&H00&)}${clean(w.w)}` }).join(' ')
      add('Quote', from, to, `{\\q0\\an8\\pos(${W / 2},${Math.round(H * (tall ? 0.645 : 0.72))})\\fad(240,240)}${text}`)
      add('Quote', from, to, `{\\an5\\pos(${W / 2},${Math.round(H * (tall ? 0.62 : 0.7))})\\fs${r(tall ? 460 : 300)}\\1c${BRASS}\\shad0\\fad(240,240)}“`, 1)
    })
  } else if (o.style === 'number') {
    // Small calm lines; a number in the voice becomes a huge counter that runs up to its value.
    const group = lines(words, 6, 26)
    group.forEach((line, i) => {
      const from = line[0].t, to = end(group, i)
      const n = line.findIndex((w) => /\d/.test(w.w))
      add('Small', from, to, `{\\q0\\fad(80,60)}${line.map((w, j) => `{\\1c${j === n ? BRASS : WHITE}}${strip(w.w)}`).join(' ')}`)
      if (n < 0) return
      const raw = strip(line[n].w), value = Number(raw.replace(/[^\d]/g, '')), suffix = raw.replace(/[\d.,]/g, '')
      if (!Number.isFinite(value)) return
      const t0 = line[n].t, run = 0.7, step = 0.04, y = Math.round(H * (tall ? 0.5 : 0.45))
      for (let s = 0; s < run - 1e-9; s += step) {
        const p = 1 - Math.pow(1 - s / run, 3)
        add('Count', t0 + s, t0 + s + step, `{\\pos(${W / 2},${y})${s === 0 ? '\\fscx70\\fscy70\\t(0,120,\\fscx100\\fscy100)' : ''}}${Math.round(value * p)}${suffix}`, 1)
      }
      add('Count', t0 + run, to, `{\\pos(${W / 2},${y})\\fad(0,120)\\t(0,120,\\fscx108\\fscy108)\\t(120,260,\\fscx100\\fscy100)}${value}${suffix}`, 1)
    })
  } else if (o.style === 'quiet') {
    // Small, calm, sentence case: for serious topics, it never fights the face.
    const group = lines(words, 8, 44)
    group.forEach((line, i) => add('Quiet', line[0].t, end(group, i), `{\\q0\\fad(140,140)}${line.map((w) => clean(w.w)).join(' ')}`))
  } else if (o.style === 'marker') {
    // Black words on a white paper strip, the spoken word marked in yellow, slightly tilted like by hand.
    const group = lines(words, 3, 16)
    group.forEach((line, i) => {
      const from = line[0].t
      const text = line.map((w, j) => { const t0 = ms(w.t - from), t1 = until(line, j, from); return `{\\3c${WHITE}\\t(${t0},${t0 + 1},\\3c${LEMON})\\t(${t1},${t1 + 1},\\3c${WHITE})}${strip(w.w).toUpperCase()}` }).join(' ')
      add('Mark', from, end(group, i), `{\\q0\\frz2\\fad(50,40)}${text}`)
    })
  } else if (o.style === 'run') {
    // The running word: 1 word at a time, thin and slanted, in small letters, in the middle of the frame in front of the speaker, with a
    // soft shadow under it and nothing else. Words that stand in the picture as a word block are left out; a word of a block line carries
    // the line's tag, so the render leaves it out only when that line really stands.
    const at = `\\an5\\pos(${Math.round(W / 2)},${Math.round(H * (tall ? 0.65 : 0.8))})`, mute = o.mute ?? []
    words.forEach((w, i) => {
      const text = strip(w.w).toLocaleLowerCase(), m = mute.find((x) => w.t >= x.from - 0.03 && w.t < x.to)
      if (!text || (m && !m.tag)) return
      const to = Math.min(o.duration, i + 1 < words.length ? Math.min(words[i + 1].t, w.e + 0.6) : w.e + 0.5)
      add('Run', w.t, to, `{${at}\\fad(40,30)\\1c&H000000&\\1a&H50&\\blur${(11 * u).toFixed(1)}}${text}`, 0, m?.tag)
      add('Run', w.t, to, `{${at}\\fad(40,30)\\fscx95\\fscy95\\t(0,90,\\fscx100\\fscy100)}${text}`, 1, m?.tag)
    })
  }
  // A thin bar that fills over the length of the clip: viewers see how much is left. Calm styles go without.
  if (o.progress !== false && !calm) add('Bar', 0, o.duration, `{\\an7\\pos(0,${H - r(10)})\\p1\\fscx0\\t(0,${ms(o.duration)},\\fscx100)}m 0 0 l ${W} 0 ${W} ${r(10)} 0 ${r(10)}{\\p0}`)

  return [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 2', 'ScaledBorderAndShadow: yes', 'YCbCr Matrix: TV.709', '',
    '[V4+ Styles]', 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles, '',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events, '',
  ].join('\n')
}

/** The words of the stretches a clip is cut from, moved onto the clip's own timeline. Each part brings the words of its own source. */
export function wordsOnTimeline(parts: { from: number; to: number; words: Word[] }[]) {
  const out: Word[] = []
  let at = 0
  for (const p of parts) {
    for (const w of p.words) if (w.t >= p.from - 0.02 && w.e <= p.to + 0.05) out.push({ w: w.w, t: Math.round((w.t - p.from + at) * 100) / 100, e: Math.round((Math.min(w.e, p.to) - p.from + at) * 100) / 100 })
    at += p.to - p.from
  }
  return out
}
