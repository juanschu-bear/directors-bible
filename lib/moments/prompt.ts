import { HOOK_MAX_S, MAX_MOMENTS, MOMENT_MAX_S, MOMENT_MIN_S, transcriptText, type Measures, type Word } from './shared'
import type { Trait } from '../hooks-shared'

const LANGUAGE = { de: 'German', en: 'English', es: 'Spanish' } as const

/** The cutter's brief. Fixed, so the same clip read twice is judged by the same rules. */
export const MOMENTS_SYSTEM = `You are the cutter of a film platform. You go through 1 piece of raw material and mark the moments worth cutting a short vertical clip around (15 to 60 seconds, for TikTok, Instagram, LinkedIn).

You get: the transcript with times, measurements of the sound and the picture, a few frames with their times, the film maker's best performing first lines and the rules of their own voice.

Kinds of moments:
- hook: a sentence that works as the first 2 seconds of a clip on its own. It stops the scroll without any context: a bold claim, an accusation, a confession, a warning, a reversal. At most ${HOOK_MAX_S} seconds.
- punch: a sentence that lands a thought and can end a clip.
- number: a concrete number or amount that makes a point tangible.
- contrast: what most people believe against what is said here, or before against after.
- question: a question the viewer wants answered.
- story: a short self-contained story or example with a beginning and an end.
- peak: the strongest stretch of sound or energy (laughter, applause, a loud chorus, a drop in the music, a burst of movement).
- visual: something worth seeing even without sound (a gesture, an action, a reveal, a strong image).

Rules:
- Every moment is understandable without what came before it. It starts at the beginning of a sentence and ends at its end. Use the times of the transcript.
- A moment lasts between ${MOMENT_MIN_S} and ${MOMENT_MAX_S} seconds. Moments may overlap when they serve different purposes (a hook inside a longer story).
- strength 3: carries a clip alone, would stop the scroll. 2: strong. 1: usable. Be strict, most material has few 3s.
- Judge against the film maker's own best first lines and voice rules: what fits their voice and what has worked for them counts more than what is merely correct.
- Without speech, moments come only from the frames, the movement and the sound. Never invent spoken words.
- line: the first words spoken in the moment, at most 12, unchanged, in the language they were spoken. Empty for moments without speech. The full text is taken from the transcript, so never copy whole passages.
- title: at most 8 words that name the moment. why: 1 short sentence on why it works as a clip. summary: 1 or 2 plain sentences on what the material is about.
- board: the 3 to 6 words put on screen as the headline of a clip that starts with this moment. It makes people stay without giving the answer away. Write it in the language spoken in the material (without speech, in the language of the title).
- In title, why and summary: never the words "avatar", "AI avatar" or "artificial"; say "Extended Expert". No dashes, write numbers as digits.
- At most ${MAX_MOMENTS} moments, the best ones.

Answer with 1 JSON object and nothing else:
{"summary": "...", "language": "<ISO code of the spoken language, empty without speech>", "moments": [{"from": 0.0, "to": 0.0, "kind": "hook", "title": "...", "line": "...", "strength": 3, "why": "...", "board": "..."}]}`

const round = (n: number) => Math.round(n * 10) / 10

/** The loudest stretches of a clip, as a short list instead of hundreds of numbers. */
function peaks(loud: number[], take = 8) {
  return loud.map((v, i) => ({ t: i / 2, v })).filter((p) => p.v > -40).sort((a, b) => b.v - a.v).slice(0, take).sort((a, b) => a.t - b.t).map((p) => `${p.t.toFixed(1)}s (${round(p.v)} LUFS)`).join(', ')
}

export function momentsPrompt(o: { lang: 'de' | 'en' | 'es'; measures: Measures; words: Word[]; frames: number[]; hooks: { line: string; form: string; views: number }[]; voice: Trait[] }) {
  const m = o.measures
  const still = m.motion.map((v, s) => (v < 0.2 ? s : -1)).filter((s) => s >= 0)
  const parts = [
    `Write title, why and summary in ${LANGUAGE[o.lang]}.`,
    `Material: ${round(m.duration)} seconds, ${m.width}x${m.height}${m.height > m.width ? ' (portrait)' : ''}, ${m.hasAudio ? 'with sound' : 'without sound'}.`,
    o.words.length ? `Transcript:\n${transcriptText(o.words)}` : 'Transcript: nobody speaks in this material.',
    `Silences (from-to seconds): ${m.silences.map((s) => `${round(s.from)}-${round(s.to)}`).join(', ') || 'none'}.`,
    `Loudest stretches: ${peaks(m.loudness) || 'none'}.`,
    `Cuts in the picture at: ${m.cuts.map(round).join(', ') || 'none'} seconds.`,
    `Movement per second (mean frame difference 0 to 255, below 0.2 is a frozen picture): ${m.motion.map(round).join(' ')}.${still.length ? ` Frozen seconds: ${still.join(', ')}.` : ''}`,
    m.tempo ? `Music with a steady beat of about ${m.tempo} beats per minute, beats at: ${m.beats.slice(0, 120).map(round).join(', ')}.` : '',
    `The attached frames are at these seconds, in order: ${o.frames.map(round).join(', ') || 'none'}.`,
    o.hooks.length ? `The film maker's best performing first lines (views, form, line):\n${o.hooks.map((h) => `${h.views} | ${h.form || '-'} | ${h.line}`).join('\n')}` : '',
    o.voice.length ? `Rules of the film maker's voice (name: value, note; "avoid" means never):\n${o.voice.map((v) => `${v.avoid ? 'avoid ' : ''}${v.name}: ${v.value}${v.note ? `, ${v.note}` : ''}`).join('\n')}` : '',
  ]
  return parts.filter(Boolean).join('\n\n')
}
