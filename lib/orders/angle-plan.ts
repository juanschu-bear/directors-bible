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

/** How much of the sentence is filmed again: its first 3 seconds, or all of it. */
export type AngleLength = 'short' | 'full'

/**
 * The stretch of the cut that the sentence fills (pictures over it included: the voice goes on under them), in seconds of its clip, with
 * room on both sides so the lips can still be moved a few frames against the voice; at least 3 s, at most 30. Short takes its first 3
 * seconds: the strongest part of a sentence is usually its start, and the rest keeps the speaker.
 */
export function angleSpan(parts: CutPart[], keep: number, clipDuration: number, length: AngleLength = 'full') {
  const own = parts.filter((p) => p.keep === keep)
  if (!own.length) return null
  const a = Math.min(...own.map((p) => p.from)), b = Math.max(...own.map((p) => p.to))
  const { seconds } = anglePrice(length === 'short' ? ANGLE_MIN_S : Math.ceil(b - a + 1))
  if (clipDuration < seconds) return null
  const from = Math.max(0, Math.min(clipDuration - seconds, a - 0.4))
  return { from: Math.round(from * 1000) / 1000, seconds }
}

/**
 * The 2 prices of several cameras for 1 sentence, each length checked on its own: a clip too short for the whole sentence can still give its
 * first 3 seconds. `whole` says the 3 seconds already hold the whole sentence. Null when not even 3 seconds fit.
 */
export function angleQuote(parts: CutPart[], keep: number, clipDuration: number) {
  const shortSpan = angleSpan(parts, keep, clipDuration, 'short')
  if (!shortSpan) return null
  const fullSpan = angleSpan(parts, keep, clipDuration, 'full')
  const short = anglePrice(shortSpan.seconds)
  const whole = !!fullSpan && fullSpan.seconds <= short.seconds
  return { short, full: fullSpan && !whole ? anglePrice(fullSpan.seconds) : null, whole }
}

/** The camera positions a new angle can use. The drone only where the place is outside or very large. */
export const ANGLE_VIEWS = {
  side: 'from the side in profile',
  low: 'a low angle close to the face',
  high: 'a high three-quarter angle from above',
  behind: 'from behind over the shoulder',
  wide: 'a wide shot from further away that shows the whole place',
  drone: 'an aerial drone shot slowly circling above',
  push: 'a slow push-in from the other side',
} as const
export type AngleView = keyof typeof ANGLE_VIEWS
export const angleViewIds = Object.keys(ANGLE_VIEWS) as AngleView[]
/** How the director saw the moment: who speaks and where, in a few plain words, and the camera positions that suit that place. */
export type AngleLook = { who?: string; place?: string; outdoor?: boolean; views?: AngleView[] }

/** How many new views fit the length: a short stretch gets 2, a long one 4. */
export const viewsFor = (seconds: number) => (seconds <= 4 ? 2 : seconds <= 8 ? 3 : 4)

/** The camera moves as 1 description, specific to the person and the place when the director saw them, and back to the front at the end. */
export function anglePrompt(seconds: number, look: AngleLook = {}) {
  const n = viewsFor(seconds)
  const picked = (look.views ?? []).filter((v, i, all) => v in ANGLE_VIEWS && all.indexOf(v) === i && (v !== 'drone' || look.outdoor))
  const views = [...picked, ...(['side', 'low', 'high', 'push'] as AngleView[]).filter((v) => !picked.includes(v))].slice(0, n).map((v) => ANGLE_VIEWS[v])
  const who = look.who?.trim() ? look.who.trim().slice(0, 90) : 'the person'
  const place = look.place?.trim() ? `Same ${look.place.trim().slice(0, 90)}, same light` : 'Same place, same light'
  return `Turn @video_1 into multi-camera coverage of the same moment: ${who} keeps saying exactly the same words with the same lip movements, facial expressions, hand gestures and timing, while the edit cuts between camera positions that were never filmed, ${views.join(', then ')}, and back to the original front view. ${place}, same clothes, realistic skin, no text, no extra people.`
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
