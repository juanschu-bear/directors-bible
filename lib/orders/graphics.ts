import { FONTS } from '../series/captions'
import type { Graphic } from './shared'

/**
 * The graphics of a video as 1 subtitle file: a number that counts up to its value, a quote, or a card. They play over the blurred speaker
 * while the voice goes on, so a sum or a sentence becomes the picture. Burned in before the captions, with the same fonts.
 */
export type GraphicItem = { at: number; dur: number; g: Graphic }

const GOLD = '&H0045C4F6', WHITE = '&H00FFFFFF', INK = '&H00141010', SHADE = '&H78000000', CARD = '&H20141010', MUTED = '&H00C8D2CE'
const clean = (s: string) => s.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim()
function stamp(s: number) {
  const cs = Math.max(0, Math.round(s * 100))
  const h = Math.floor(cs / 360000), m = Math.floor((cs % 360000) / 6000), sec = Math.floor((cs % 6000) / 100)
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

/** Splits "$2.000.000" or "7 días" into what stays and the whole number that can count up; null when there is nothing to count. */
export function countable(text: string): { prefix: string; value: number; sep: string; suffix: string } | null {
  const m = /^(\D*?)(\d{1,3}(?:([.,\s])\d{3})+|\d+)(?![.,]\d)(.*)$/.exec(text.trim())
  if (!m) return null
  const value = Number(m[2].replace(/\D/g, ''))
  if (!Number.isFinite(value) || value <= 0) return null
  return { prefix: m[1], value, sep: m[3] ?? '', suffix: m[4] }
}
const grouped = (n: number, sep: string) => (sep ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep) : String(n))

/** Breaks a text into lines of about `max` characters without splitting words. */
function wrap(text: string, max: number) {
  const out: string[] = []
  for (const w of text.split(' ')) { const last = out.at(-1); if (last && (last + ' ' + w).length <= max) out[out.length - 1] = last + ' ' + w; else out.push(w) }
  return out
}

/**
 * A quote in the marks of its language: German ones for German text, otherwise the ones English and Spanish both read. The director may
 * already have put marks around it; they are taken off first, so there is only 1 pair.
 */
export function quoted(text: string): string {
  const bare = text.replace(/^[«»"“”„‚‘’'\s]+|[«»"“”„‚‘’'\s]+$/g, '')
  const german = /[äöüß]/i.test(bare) || /\b(und|ich|nicht|das|ist|du|wir|mit|auf|sich|dass)\b/i.test(bare)
  return german ? `„${bare}“` : `“${bare}”`
}

export function graphicsAss(o: { width: number; height: number; items: GraphicItem[] }): string {
  if (!o.items.length) return ''
  const { width: W, height: H } = o
  const u = Math.min(W, H) / 1080, tall = H > W
  const r = (n: number) => Math.round(n * u)
  const style = (name: string, font: string, size: number, c1: string, c3: string, c4: string, border: number, outline: number, shadow: number) =>
    `Style: ${name},${font},${r(size)},${c1},${c1},${c3},${c4},0,0,0,0,100,100,0,0,${border},${(outline * u).toFixed(1)},${(shadow * u).toFixed(1)},5,0,0,0,1`
  const head = [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 2', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]', 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    style('Big', FONTS.headline, tall ? 230 : 190, GOLD, INK, SHADE, 1, 8, 5),
    style('Label', FONTS.cinema, tall ? 60 : 50, WHITE, INK, SHADE, 1, 4, 2),
    style('Quote', FONTS.quote, tall ? 124 : 96, WHITE, INK, SHADE, 1, 5, 4),
    style('CardTitle', FONTS.headline, tall ? 108 : 84, GOLD, CARD, '&H00000000', 3, 34, 0),
    style('CardSub', FONTS.cinema, tall ? 58 : 46, MUTED, INK, SHADE, 1, 3, 2),
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ]
  const ev: string[] = []
  const line = (a: number, b: number, st: string, text: string, layer = 1) => ev.push(`Dialogue: ${layer},${stamp(a)},${stamp(b)},${st},,0,0,0,,${text}`)
  const cx = Math.round(W / 2)
  for (const { at, dur, g } of o.items) {
    const end = at + dur, text = clean(g.text), sub = clean(g.sub ?? '')
    const pop = (y: number) => `{\\an5\\pos(${cx},${Math.round(y)})\\fad(120,160)\\fscx82\\fscy82\\t(0,220,\\fscx100\\fscy100)}`
    if (g.type === 'number') {
      const y = H * (tall ? 0.4 : 0.42), c = countable(text)
      // The number runs up to its value in the first part of the shot, then holds.
      const run = c ? Math.min(0.75, dur * 0.4) : 0, steps = 14
      if (c) for (let k = 0; k < steps; k++) {
        const t0 = at + (run * k) / steps, t1 = at + (run * (k + 1)) / steps
        const v = Math.round((c.value * (k + 1)) / (steps + 1))
        line(t0, t1, 'Big', `{\\an5\\pos(${cx},${Math.round(y)})${k === 0 ? '\\fad(120,0)' : ''}}${c.prefix}${grouped(v, c.sep)}${c.suffix}`)
      }
      line(at + run, end, 'Big', `{\\an5\\pos(${cx},${Math.round(y)})\\fad(${c ? 0 : 120},160)${c ? '\\fscx112\\fscy112\\t(0,160,\\fscx100\\fscy100)' : ''}}${text}`)
      if (sub) line(at + 0.15, end, 'Label', `{\\an5\\pos(${cx},${Math.round(y + r(tall ? 175 : 150))})\\fad(160,160)}${sub.toUpperCase()}`)
    } else if (g.type === 'quote') {
      // Big enough to read on a phone at a glance; the line under it moves down with every line of the quote.
      const y = H * (tall ? 0.4 : 0.42), rows = wrap(quoted(text), tall ? 15 : 26)
      line(at, end, 'Quote', `${pop(y)}${rows.join('\\N')}`)
      if (sub) line(at + 0.2, end, 'Label', `{\\an5\\pos(${cx},${Math.round(y + r((tall ? 75 : 58) * rows.length + 70))})\\fad(160,160)}${sub}`)
    } else {
      // A long title breaks into lines on the card instead of running off the frame; the line under it sits below the last one.
      const y = H * (tall ? 0.36 : 0.4), rows = wrap(text, tall ? 18 : 30)
      line(at, end, 'CardTitle', `${pop(y)}${rows.join('\\N')}`)
      const under = wrap(sub, tall ? 30 : 48)
      if (sub) line(at + 0.15, end, 'CardSub', `{\\an5\\pos(${cx},${Math.round(y + r((tall ? 66 : 52) * rows.length + 90 + (tall ? 35 : 28) * (under.length - 1)))})\\fad(160,160)}${under.join('\\N')}`)
    }
  }
  return [...head, ...ev].join('\n') + '\n'
}
