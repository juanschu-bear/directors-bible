import { cutParts, type CutClip, type CutPart, type CutPlan } from './shared'

/** Pure rules for a new camera angle of 1 sentence: what it costs, which stretch is filmed again, and how the camera moves. */

/** The 1080p rate of the edit model per second, as its API price list gave it on 2026-12-07; the price shown before the click uses it. */
export const ANGLE_USD_PER_SECOND = 0.23

export const ANGLE_MIN_S = 3
export const ANGLE_MAX_S = 30

/** The price of 1 angle before the click: the seconds that are generated times the rate, rounded up to the cent. */
export function anglePrice(seconds: number) {
  const s = Math.max(ANGLE_MIN_S, Math.min(ANGLE_MAX_S, Math.round(seconds)))
  return { seconds: s, usd: Math.ceil(s * ANGLE_USD_PER_SECOND * 100) / 100 }
}

/**
 * The stretch of the cut that the sentence fills (pictures over it included: the voice goes on under them), in seconds of its clip, with
 * room on both sides so the lips can still be moved a few frames against the voice; at least 3 s, at most 30.
 */
export function angleSpan(parts: CutPart[], keep: number, clipDuration: number) {
  const own = parts.filter((p) => p.keep === keep)
  if (!own.length) return null
  const a = Math.min(...own.map((p) => p.from)), b = Math.max(...own.map((p) => p.to))
  const { seconds } = anglePrice(Math.ceil(b - a + 1))
  if (clipDuration < seconds) return null
  const from = Math.max(0, Math.min(clipDuration - seconds, a - 0.4))
  return { from: Math.round(from * 1000) / 1000, seconds }
}

/** The camera moves for the length of the stretch, as 1 description: a short sentence gets 2 new views, a long one 4. */
export function anglePrompt(seconds: number) {
  const views = ['from the side in profile', 'a low angle close to the face', 'a high three-quarter angle from above', 'a slow push-in from the other side']
  const n = seconds <= 4 ? 2 : seconds <= 8 ? 3 : 4
  return `Turn @video_1 into multi-camera coverage of the same moment: the person keeps saying exactly the same words with the same lip movements, facial expressions, hand gestures and timing, while the edit cuts between camera positions that were never filmed, ${views.slice(0, n).join(', then ')}, and back to the original front view. Same place, same light, same clothes, realistic skin, no text, no extra people.`
}

/**
 * The cut as it will be once the sentence has its angle: a sentence with an angle is a stretch of its own (sentences that ran together
 * are split there, and a kept pause before it goes with it), so its stretch is measured on that cut, with a stand-in clip for the angle.
 */
export function partsWithAngle(plan: CutPlan, clips: CutClip[], keep: number, o: Parameters<typeof cutParts>[2]): CutPart[] {
  const probe = clips.length
  const p = { ...plan, keep: plan.keep.map((k, i) => (i === keep ? { ...k, angle: { clip: probe, from: 0, lag: 0 } } : k)) }
  return cutParts(p, [...clips, { duration: 1e6, words: [], sentences: [], video: true }], o)
}
