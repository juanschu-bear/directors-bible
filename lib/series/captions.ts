import type { Word } from '../moments/shared'

/**
 * Captions burned into a clip of a series, written as an ASS script for libass (the subtitles filter of ffmpeg).
 * 4 house styles. Each one carries the spoken words in time, lifts the word being spoken and the 1 word per line that matters most,
 * and puts the clip's title on a board for the first seconds. Pure, so it is tested without rendering.
 */
export const CAPTION_STYLES = ['headline', 'board', 'cinema', 'single'] as const
export type CaptionStyle = (typeof CAPTION_STYLES)[number]
export type CaptionInput = { width: number; height: number; duration: number; words: Word[]; style: CaptionStyle; title: string; progress?: boolean }

/** The font family names inside the bundled font files (renamed copies of Anton, Archivo Black and DM Sans, all under the SIL Open Font License). */
export const FONTS = { headline: 'DOS Headline', board: 'DOS Board', cinema: 'DOS Cinema' } as const

// ASS colours are &HAABBGGRR, alpha 00 is opaque.
const WHITE = '&H00FFFFFF', INK = '&H00141010', BRASS = '&H004EC1F2', CORAL = '&H006E7BF2', SHADE = '&H64000000', BOX = '&H28101010'
const ms = (s: number) => Math.max(0, Math.round(s * 1000))
const stamp = (s: number) => {
  const cs = Math.max(0, Math.round(s * 100))
  const h = Math.floor(cs / 360000), m = Math.floor((cs % 360000) / 6000), sec = Math.floor((cs % 6000) / 100)
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}
/** Braces and backslashes would be read as override tags. */
const clean = (s: string) => s.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim()
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, '')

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
  const styles = [
    `Style: Head,${FONTS.headline},${Math.round(128 * u)},${WHITE},${WHITE},${INK},${SHADE},0,0,0,0,100,100,1,0,1,${(7 * u).toFixed(1)},${(3 * u).toFixed(1)},2,${Math.round(70 * u)},${Math.round(70 * u)},${Math.round(H * (tall ? 0.27 : 0.12))},1`,
    `Style: Board,${FONTS.board},${Math.round(64 * u)},${WHITE},${WHITE},${BOX},${SHADE},0,0,0,0,100,100,0,0,3,${(18 * u).toFixed(1)},0,2,${Math.round(90 * u)},${Math.round(90 * u)},${Math.round(H * (tall ? 0.24 : 0.1))},1`,
    `Style: Cine,${FONTS.cinema},${Math.round(66 * u)},${WHITE},${WHITE},${INK},${SHADE},0,0,0,0,100,100,0.5,0,1,${(2.5 * u).toFixed(1)},${(2 * u).toFixed(1)},2,${Math.round(110 * u)},${Math.round(110 * u)},${Math.round(H * (tall ? 0.16 : 0.08))},1`,
    `Style: One,${FONTS.headline},${Math.round(190 * u)},${WHITE},${WHITE},${INK},${SHADE},0,0,0,0,100,100,2,0,1,${(9 * u).toFixed(1)},${(4 * u).toFixed(1)},5,${Math.round(60 * u)},${Math.round(60 * u)},0,1`,
    `Style: Title,${FONTS.board},${Math.round(76 * u)},${INK},${INK},${BRASS},&H00000000,0,0,0,0,100,100,0,0,3,${(22 * u).toFixed(1)},0,8,${Math.round(90 * u)},${Math.round(90 * u)},${Math.round(H * (tall ? 0.11 : 0.07))},1`,
    `Style: Bar,${FONTS.board},20,${BRASS},${BRASS},&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
  ]
  const events: string[] = []
  const add = (style: string, from: number, to: number, text: string) => { if (to - from > 0.04) events.push(`Dialogue: 0,${stamp(from)},${stamp(to)},${style},,0,0,0,,${text}`) }
  const words = o.words.filter((w) => clean(w.w) && w.e > 0 && w.t < o.duration)

  // The title on a board for the first seconds: the reason to keep watching, before the first word has landed.
  const title = clean(o.title)
  if (title) add('Title', 0, Math.min(3.2, o.duration), `{\\q0\\fad(140,220)\\fscx92\\fscy92\\t(0,160,\\fscx100\\fscy100)}${o.style === 'cinema' ? title : title.toUpperCase()}`)

  const end = (group: Word[][], i: number) => Math.min(o.duration, i + 1 < group.length ? group[i + 1][0].t : group[i].at(-1)!.e + 0.5)
  if (o.style === 'single') {
    // 1 word at a time, punched in: the fastest rhythm, for short clips.
    words.forEach((w, i) => {
      const to = Math.min(o.duration, i + 1 < words.length ? Math.min(words[i + 1].t, w.e + 0.6) : w.e + 0.5)
      const hot = /\d/.test(w.w) || bare(w.w).length >= 8
      add('One', w.t, to, `{\\fscx72\\fscy72\\t(0,70,\\fscx112\\fscy112)\\t(70,150,\\fscx100\\fscy100)${hot ? `\\1c${BRASS}` : ''}}${clean(w.w).replace(/[,.;:]+$/, '').toUpperCase()}`)
    })
  } else {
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
  }
  // A thin bar that fills over the length of the clip: viewers see how much is left.
  if (o.progress !== false && o.style !== 'cinema') add('Bar', 0, o.duration, `{\\an7\\pos(0,${H - Math.round(10 * u)})\\p1\\fscx0\\t(0,${ms(o.duration)},\\fscx100)}m 0 0 l ${W} 0 ${W} ${Math.round(10 * u)} 0 ${Math.round(10 * u)}{\\p0}`)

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
