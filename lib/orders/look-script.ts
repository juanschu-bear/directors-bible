// The look of a film, as plain JavaScript for the render in isolated compute (no packages, no imports). First every clip is corrected
// from what it shows itself (levels, exposure, white balance), then the same film grade goes on top, all in 1 colour table (.cube).
// The finish (glow, edges, crispness, grain) runs after the colour, before the graphics and captions are burned in.
export const lookCode = String.raw`
const { execFileSync: lookExec } = require('node:child_process')
/** Reads small frames of the clip and measures its light and its colour cast. */
function analyse(ff, file, from = 0, dur = 0) {
  const W = 96
  const args = ['-hide_banner', '-loglevel', 'error', ...(from ? ['-ss', String(from)] : []), ...(dur ? ['-t', String(dur)] : []), '-i', file, '-vf', 'fps=1/2,scale=' + W + ':-2', '-frames:v', '40', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
  const buf = lookExec(ff, args, { maxBuffer: 64 * 1024 * 1024 })
  const lin = (v) => Math.pow(v / 255, 2.2)
  const lum = []
  let sr = 0, sg = 0, sb = 0, n = 0, chroma = 0
  for (let i = 0; i < buf.length; i += 3) {
    const r = lin(buf[i]), g = lin(buf[i + 1]), b = lin(buf[i + 2])
    chroma += (Math.max(buf[i], buf[i + 1], buf[i + 2]) - Math.min(buf[i], buf[i + 1], buf[i + 2])) / 255
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    lum.push(y)
    // The cast is read from the middle tones only: deep shadows are noise, highlights are often lamps or screens.
    if (y > 0.02 && y < 0.5) { sr += r; sg += g; sb += b; n++ }
  }
  lum.sort((a, b) => a - b)
  const q = (p) => lum[Math.min(lum.length - 1, Math.floor(p * lum.length))]
  return { low: q(0.02), mid: q(0.5), upper: q(0.95), high: q(0.985), mean: n ? [sr / n, sg / n, sb / n] : [0.18, 0.18, 0.18], chroma: chroma / (buf.length / 3) }
}

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t) }

/** Hue of a colour in degrees, 0 to 360. */
function hueOf(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  if (d < 1e-6) return 0
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  return h < 0 ? h + 360 : h
}

/**
 * The colour table. Correction: a partial white balance (the room keeps some of its warmth) and an exposure that puts the middle
 * where faces read well. Grade: a filmic curve with a soft toe and highlights that roll off instead of clipping, cool shadows,
 * warm highlights, skin kept natural, colour lifted where it is weak.
 *
 * The grade goes on only as strongly as the clip carries it: the brightest parts of the clip (a white shirt, a face in a dark room) may
 * get a little brighter and never burn out, and the middle never sinks much. How strongly is worked out from the clip's own light, so a
 * clip that is already well lit keeps its light and only a flat or grey clip gets the whole grade.
 */
function makeCube(stats, style = {}, size = 33) {
  const grade = gradeOf(stats, style)
  const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  const strength = lightStrength(stats, (x) => luma(grade(x, x, x)))
  const lines = ['TITLE "Director look"', 'LUT_3D_SIZE ' + size, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1']
  for (let bi = 0; bi < size; bi++) for (let gi = 0; gi < size; gi++) for (let ri = 0; ri < size; ri++) {
    const r0 = ri / (size - 1), g0 = gi / (size - 1), b0 = bi / (size - 1)
    const [r1, g1, b1] = grade(r0, g0, b0)
    // The grade only part of the way: every colour moves from the clip's own towards the graded one by the strength the clip carries.
    const r = clamp(mix(r0, r1, strength)), g = clamp(mix(g0, g1, strength)), b = clamp(mix(b0, b1, strength))
    lines.push(r.toFixed(5) + ' ' + g.toFixed(5) + ' ' + b.toFixed(5))
  }
  return lines.join('\n') + '\n'
}

/**
 * How much of the grade's light a clip takes, 0 to 1: as much as keeps its brightest parts under burning out and its middle from sinking.
 * The clip's own light, in screen values: p50 the middle, p95 the bright parts (a shirt, a face), p99 the brightest (lamps, windows).
 * Flat footage (grey blacks, dull whites, like a camera's flat profile) may be stretched much further: there the grade is the point.
 */
function lightStrength(stats, tone) {
  const toG = (v) => Math.pow(v, 1 / 2.2)
  const p50 = toG(stats.mid), p95 = toG(stats.upper ?? stats.high), p99 = toG(stats.high), p02 = toG(stats.low)
  const flat = smooth(0.08, 0.18, p02) * (1 - smooth(0.78, 0.9, p99))
  const at = (x, k) => mix(x, tone(x), k)
  const ok = (k) =>
    at(p99, k) <= Math.max(p99, Math.min(0.92, p99 + mix(0.05, 0.3, flat))) &&
    at(p95, k) <= p95 + mix(0.07, 0.3, flat) &&
    at(p50, k) >= p50 - 0.06
  let k = 1
  while (k > 0 && !ok(k)) k = Math.round((k - 0.02) * 100) / 100
  return Math.max(0, k)
}

/** The grade itself for 1 colour, screen values in and out, at full strength. */
function gradeOf(stats, style = {}) {
  let a = stats
  const s = { warmth: 0.6, contrast: 1.0, shadowsTeal: 1.0, highlightsWarm: 1.0, vibrance: 1.0, ...style }
  // Levels: grey blacks and dull whites (flat camera profiles, haze) are stretched to a real black and a real white.
  const toG = (v) => Math.pow(v, 1 / 2.2)
  const bp = Math.min(toG(a.low) * 0.85, 0.16), wp = Math.max(Math.min(toG(a.high) * 1.12, 1), 0.6)
  const lv = (v) => clamp((v - bp) / (wp - bp))
  const levelLin = (y) => Math.pow(lv(toG(y)), 2.2)
  a = { ...a, mid: levelLin(a.mid), high: levelLin(a.high), mean: a.mean.map(levelLin) }
  // Washed-out colour (a flat profile) gets lifted much more than footage that already has colour.
  const satBoost = 1 + 0.9 * (1 - smooth(0.04, 0.14, a.chroma ?? 0.12))
  const meanY = 0.2126 * a.mean[0] + 0.7152 * a.mean[1] + 0.0722 * a.mean[2]
  // Keep part of the cast: a room lit by warm lamps should stay warm, only less orange.
  const wb = a.mean.map((c) => Math.pow(meanY / Math.max(c, 1e-4), 0.3 * (1 - s.warmth * 0.5)))
  // The middle moves only halfway towards a well-read level: a night room stays a night room, a dull one gets lifted.
  const exposure = clamp(Math.pow(0.11 / Math.max(a.mid, 1e-4), 0.5), 0.7, 1.5)
  // Filmic curve (a rational fit of the ACES look), normalised so that the clip's brightest part lands just under white.
  const aces = (x) => (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)
  const top = Math.max(a.high * exposure * 2.0, 0.8)
  const norm = 1 / aces(top)
  return (r0, g0, b0) => {
    let r = Math.pow(lv(r0), 2.2), g = Math.pow(lv(g0), 2.2), b = Math.pow(lv(b0), 2.2)
    r *= wb[0] * exposure; g *= wb[1] * exposure; b *= wb[2] * exposure
    r = clamp(aces(r) * norm); g = clamp(aces(g) * norm); b = clamp(aces(b) * norm)
    // Back to the screen's curve, then a gentle contrast around the middle.
    r = Math.pow(r, 1 / 2.2); g = Math.pow(g, 1 / 2.2); b = Math.pow(b, 1 / 2.2)
    const k = 0.14 * s.contrast
    const sc = (v) => clamp(v + k * Math.sin((v - 0.5) * Math.PI) * 0.5 + 0.0)
    r = sc(r); g = sc(g); b = sc(b)
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b
    // Skin: warm hues between red and yellow with some colour in them stay as they are.
    const h = hueOf(r, g, b), sat = Math.max(r, g, b) - Math.min(r, g, b)
    const skin = smooth(0, 0.08, sat) * (1 - smooth(18, 34, Math.abs(h - 25)))
    const sh = Math.pow(1 - L, 2.2) * (1 - skin * 0.8) * s.shadowsTeal, hi = Math.pow(L, 2.4) * s.highlightsWarm
    r += -0.02 * sh + 0.012 * hi; g += 0.012 * sh + 0.002 * hi; b += 0.018 * sh - 0.012 * hi
    // Vibrance: weak colours get more, strong colours and skin barely change.
    const sat2 = Math.max(r, g, b) - Math.min(r, g, b)
    const boost = (1 + 0.22 * s.vibrance * (1 - smooth(0.05, 0.45, sat2)) * (1 - skin * 0.6)) * satBoost
    const L2 = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const calm = boost * (1 - 0.12 * skin)
    r = clamp(mix(L2, r, calm)); g = clamp(mix(L2, g, calm)); b = clamp(mix(L2, b, calm))
    return [r, g, b]
  }
}

/**
 * The finish after the colour, as a piece of filter graph: a soft glow around the brightest parts (lamps, a white shirt), slightly darker edges,
 * a little crispness and a fine grain. Captions are burned in after this, so they stay clean.
 *
 * The glow is worked out on a picture a quarter of the size and scaled back up, and it only brightens: it is laid over the light of the
 * picture and leaves its colour as it is (laid over the colour planes it would tint the picture).
 */
const finish = (w, h) => "split[fa][fb];[fb]scale=" + Math.round(w / 4) + ":" + Math.round(h / 4) + ",curves=all='0/0 0.7/0 1/1',gblur=sigma=10,scale=" + w + ":" + h + "[fg];[fa][fg]blend=c0_mode=screen:c0_opacity=0.25:c1_mode=normal:c1_opacity=1:c2_mode=normal:c2_opacity=1,vignette=a=PI/7:mode=forward,unsharp=3:3:0.4:3:3:0,noise=c0s=3:c0f=t"

`
