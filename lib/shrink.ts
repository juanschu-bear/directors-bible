/**
 * Large camera files are shrunk in the browser before they go up. The resolution can stay (4K stays 4K);
 * what drops is the data per second, which cameras record far above what a cut needs.
 */
export const SOURCE_LIMIT = 2 * 1024 ** 3
/** Above this a clip is shrunk first; below it goes up as it is. */
export const SHRINK_ABOVE = 500 * 1024 ** 2
/** The server accepts clips up to 1 hour. */
export const SOURCE_MAX_SECONDS = 3600
export const AUDIO_BITRATE = 192_000

export type ShrinkPlan = {
  key: 'keep' | 'hd'
  /** Shown on the button: 4K, 1440p, 1080p and so on. */
  res: string
  width: number
  height: number
  bitrate: number
  bytes: number
  fits: boolean
}
type Probe = { width: number; height: number; duration: number }

/** Data rates per picture size: the one aimed for, and the lowest that still looks clean. */
function rates(short: number): [number, number] {
  if (short >= 2000) return [30e6, 12e6]
  if (short >= 1400) return [16e6, 8e6]
  // 1080p: Instagram and TikTok compress again anyway; 6 Mbit/s keeps uploads short on slow lines.
  if (short >= 1000) return [6e6, 3e6]
  return [6e6, 2.5e6]
}
function resName(short: number) {
  return short >= 2000 ? '4K' : `${short}p`
}
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

function plan(key: ShrinkPlan['key'], width: number, height: number, duration: number): ShrinkPlan {
  const short = Math.min(width, height)
  const [aim, low] = rates(short)
  // The whole file has to fit under the limit with a little room for the container.
  const room = (SOURCE_LIMIT * 0.94 * 8) / Math.max(1, duration) - AUDIO_BITRATE
  const bitrate = Math.round(Math.min(aim, room))
  const fits = bitrate >= low && duration <= SOURCE_MAX_SECONDS
  return { key, res: resName(short), width, height, bitrate, bytes: Math.round(((bitrate + AUDIO_BITRATE) * duration) / 8 * 1.01), fits }
}

/** The choices for one clip: keep its size, and 1080p when the clip is bigger than that. */
export function shrinkPlans(p: Probe): ShrinkPlan[] {
  const w = even(p.width), h = even(p.height), short = Math.min(w, h)
  const out = [plan('keep', w, h, p.duration)]
  if (short > 1150) {
    const s = 1080 / short
    out.push(plan('hd', even(w * s), even(h * s), p.duration))
  }
  return out
}

/** Which plan a clip takes when the choice was made on another clip. */
export function pickPlan(plans: ShrinkPlan[], key: ShrinkPlan['key']) {
  return plans.find((x) => x.key === key && x.fits) ?? plans.find((x) => x.fits) ?? null
}
