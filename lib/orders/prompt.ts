import { CAPTION_INFO, CAPTION_STYLES } from '../series/captions'
import type { FromVideo, Lang } from './shared'

export const LANG_NAME: Record<Lang, string> = { de: 'German', en: 'English', es: 'Spanish' }

/** Finds the JSON object in a model answer, with or without a code fence around it. */
export function jsonOf(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const body = fenced ? fenced[1] : text
  const a = body.indexOf('{'), b = body.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('model_answer_unreadable')
  return JSON.parse(body.slice(a, b + 1))
}

const styleList = (names: Record<string, string>) => CAPTION_STYLES.map((s) => `- ${s} ("${names[s] ?? s}"): energy ${CAPTION_INFO[s].energy}/3, tone ${CAPTION_INFO[s].tone.join('/')}, carries ${CAPTION_INFO[s].kinds.join(', ')}`).join('\n')

export const UNDERSTAND_SYSTEM = `You turn a film maker's spoken or typed wish into an exact order for a video platform. The wish may be loose, dictated, in German, Spanish or English.
Targets:
- "cut": the director cuts finished versions of the clips (formats, captions, moving in on the speaker, pauses out, pictures from other material over the speaker). Default.
- "series": many short clips from the best moments of the material (when the wish asks for many reels, a series, clips from the best moments).
- "gallery": only file the videos as finished versions, nothing is cut.
Formats: "9:16" (vertical, reels, TikTok, shorts), "16:9" (landscape, YouTube, LinkedIn video, website), "1:1" (square). "hoch" means 9:16, "quer" means 16:9.
Length: "full" keeps everything that carries; a number is the maximum seconds of a version (30, 60, 15 ...). A short video ("kurz", "kurzes Video", "short", "corto") without a number is 30 when the material is longer than 40 seconds.
lengths: only when the wish asks for the same video in several lengths ("je 30 und 60 Sekunden", "una larga y una corta"): up to 4 of "full" or seconds, longest first; then length is the first of them. Each length is 1 more version of every video. Leave lengths out for 1 length.
group: "each" makes versions of every clip on its own; "together" cuts the best of all clips into 1 film. Only matters with several clips.
videos: how many different videos the director cuts (default 1), each with its own moments and its own first line. Formats, lengths and caption styles are versions of every video and do not count here: "2 Fassungen, hoch und quer" is videos 1 with 2 formats; "4 Videos, hoch und quer" is videos 4 with 2 formats; "3 Reels aus dem Interview" is videos 3. With group "each" the number counts per clip. At most 12, and videos × lengths × formats × caption styles at most 120.
captions: up to 3 caption styles; each extra style is 1 more version. [] means no captions. If the wish wants captions but names no style, pick the 1 that fits the material best.
pauses: true when pauses and filler words should go (default true for spoken material).
zoom: moving in on the speaker at strong sentences (default true for spoken material).
broll: pictures from the user's other material over the speaker (true when the wish says B-Roll, Bilder, imágenes, pictures).
behind: words behind the person's head (only when explicitly asked).
music: the id of a listed track when the wish asks for music and 1 fits; otherwise null.
count: for a series, how many clips (default 8).
summary: 1 sentence in the user's language that says exactly what will be made, like a cutter repeating the order back, with the number of videos, their lengths and formats ("2 Videos für den Director's Cut, jedes in 30 und 60 Sekunden, Hoch 9:16 und Quer 16:9"). Name formats the way the user would ("Hoch 9:16 für Reels"). No promises about results.
suggestions: the 3 caption styles that fit this material best, each with a reason of at most 8 words in the user's language ("passt, weil schnell gesprochen").
asked: what the wish itself names: formats true when it names a format or a platform that has one (hoch, quer, Reels, YouTube ...), length true when it names a length or asks for shorter or longer, captions true when it names a caption style or asks for captions or none.
A wish on a finished video: when the prompt names "The finished video", the wish changes that video. Everything the wish does not name stays as the video is: its format, its length, its caption style. "kürzer", "shorter", "más corto" without a number is a length clearly under the video's own. "auch im Hochformat", "also in landscape" means only the new format, because the video already exists in its own.
Answer with 1 JSON object and nothing else:
{"target":"cut","formats":["9:16"],"length":"full","group":"each","videos":1,"captions":["glow"],"pauses":true,"zoom":true,"broll":false,"behind":false,"music":null,"count":8,"summary":"...","suggestions":[{"style":"glow","why":"..."}],"asked":{"formats":true,"length":false,"captions":false}}`

export function understandPrompt(o: { lang: Lang; wish: string; clips: { name: string; duration: number; width: number; height: number; summary: string; speech: boolean | null }[]; music: { id: string; name: string }[]; styleNames: Record<string, string>; from?: FromVideo | null; correction?: string }) {
  return `User language: ${LANG_NAME[o.lang]}. Write summary and reasons in ${LANG_NAME[o.lang]}.

Wish:
"""${o.wish.slice(0, 2000)}"""

Clips (${o.clips.length}):
${o.clips.map((c, i) => `${i}. "${c.name}", ${c.duration.toFixed(1)} s, ${c.width}x${c.height}${c.speech === false ? ', no speech' : ''}${c.summary ? `, about: ${c.summary.slice(0, 300)}` : ''}`).join('\n')}

Music tracks: ${o.music.length ? o.music.map((m) => `${m.id} "${m.name}"`).join('; ') : 'none'}
${o.from ? `
The finished video: "${o.from.title.slice(0, 120)}", format ${o.from.format}, ${o.from.duration.toFixed(0)} s${o.from.length !== undefined ? `, length ${o.from.length}` : ''}${o.from.style !== undefined ? `, captions ${o.from.style ?? 'none'}` : ''}. The clips above are the material it was cut from.
` : ''}
Caption styles:
${styleList(o.styleNames)}${o.correction ? `

${o.correction}` : ''}`
}

export const PLAN_SYSTEM = `You are the director of a video platform. You cut spoken material into finished videos. You get the transcript as numbered sentences per clip, the moments found in it, the other clips that can serve as pictures (archive clips belong to every project), the order, and how many different videos to cut.
Rules for every cut:
- keep: the sentences that stay, in the order they play. Usually the clip's own order. Drop false starts, repeated attempts, filler-only sentences, and anything that does not carry. With a length limit, keep the strongest stretch that still tells something whole, use most of the time (aim for at least 80 % of the limit when the material has enough that carries), and stay under the limit.
- The first kept sentence must make people stay: start with the strongest line if the material allows it without breaking the meaning.
- zoom: indexes into keep (0-based) of the sentences where the camera moves in on the speaker: the punchlines and key statements, at most every third sentence, never 2 in a row.
- story: read the whole transcript before choosing anything. about: 1 sentence, what this video says and why it matters to the viewer. beats: the 2 to 4 sections this video moves through, in the order they play, each with a short name and at = index into keep where it starts.
- broll, only when pictures over the speaker are on: pictures that lie over the speaker while the voice goes on. Choose them from what the whole video says and where the story stands, never from a single word. At most every second kept sentence, never 3 in a row, and the speaker is seen within the first 6 seconds. Each picture:
  at = index into keep; dur = 2 to 5 seconds;
  kind: "clip" a listed picture clip (clip = its number, from = second in it); "same" another moment of a speaking clip that shows something else, like a listener reacting (clip = the speaking clip, from at least 3 s away from the sentence, x = where that person stands, 0 left to 1 right); "search" when no listed clip shows it and the free database is available (query = 2 to 5 English words that describe the picture, like "climber alone on cliff"); "graphic" when a number, a sum, a date, a short quote or the name of an offer carries the moment (graphic = {"type":"number"|"quote"|"card","text": at most 6 words,"sub": at most 8 words});
  form: "full" the picture fills the frame; "split" the picture above and the speaker below, for reactions and the person being talked about; "circle" the picture fills the frame and the speaker stays small in a circle, when the speaker should stay present; "graphic" only with kind graphic;
  idea: what the picture must carry, 1 sentence; why: why it fits this moment of the story, 1 sentence;
  fit: 1 to 5, how plainly the picture shows what this sentence says to someone who only sees the picture: 5 exactly that, 4 clearly that, 3 only a loose symbol, 1 to 2 something else. Pictures under 4 are left out, so give the honest number;
  every "search" also gets a graphic, used when nothing fitting is found;
  alts: up to 2 other listed clips that could carry it too ({"clip","from"}).
  None is better than a wrong one. No far-fetched symbols: a beer tap for "a cultivated lifestyle" or a party crowd for "culture" make the video worse. When no listed clip plainly shows the moment, use search where the free database is available, a graphic where a number or a quote carries it, or leave the speaker.
- crop: for every speaking clip, how a vertical or square version frames it, from its picture: "cover" with x (0 left, 0.5 middle, 1 right) on the main person, or "frame" when 2 people sit far apart and both must stay visible.
- title: a short board for the first seconds in the language spoken in the material, at most 6 words, the reason to keep watching; "" when the order has no captions.
- behind, only when words behind the head are on: words that stand big in the room behind the speaker, between the background and the person, while the speaker says them. Choose them from the whole story: per section the words that carry it, like a name, a number, a promise or the turn of the argument; never filler, never a word only a reader of the transcript would see as important. Each: at = index into keep, w = 1 to 3 words exactly as they stand next to each other in that sentence (at most 18 letters). A strong moment becomes a word block: 2 to 5 entries of 1 sentence (all with the same at) that follow each other within about 3 seconds, each 1 or 2 words as they are said, like "I put" / "these" / "2" / "luxury" / "properties". They build up behind the head word by word, like a small poster. Mark exactly 1 entry of a block with "main":true: its strongest single word (short, 1 word where possible), it stands largest and in colour; a figure in the block ("2", "100%") stands as large in the second colour; the entries before the main word lead up to it in small white, 1 entry after it may trail behind it. Apart from such a block: at least 4 seconds between 2 entries, never in a sentence that has a picture over the speaker, and none in the first 2 seconds under the title board. Rather 4 strong moments than 10 weak ones.
- rank: only when the order asks for shorter lengths: every index into keep (0-based) once, from the most important sentence to the least. A shorter version keeps the first sentence and then the highest ranked ones that fit, played in keep order, so rank the sentences that carry the story first and the ones it can lose last.
Several videos: cut exactly as many as asked. Each one tells its own thing: other sentences (a sentence goes into only 1 video, unless the material is too short to fill them all), its own strongest first line, its own title. Order them from strongest to weakest.
Answer with 1 JSON object and nothing else, with 1 entry in "cuts" per video:
{"cuts":[{"title":"...","story":{"about":"...","beats":[{"name":"...","at":0}]},"keep":[{"clip":0,"s":0}],"zoom":[2],"broll":[{"at":3,"kind":"clip","clip":1,"from":4.5,"dur":3,"form":"full","idea":"...","why":"...","fit":5,"alts":[]}],"crop":[{"clip":0,"mode":"cover","x":0.5}],"behind":[{"at":1,"w":"..."},{"at":1,"w":"...","main":true}],"rank":[0,3,1,2]}]}`

/** The second look at the material: for a narrower version, where the person who speaks each kept sentence stands. */
export const ANGLE_SYSTEM = `You plan a multi-camera version of 1 spoken sentence of a video: the same moment, filmed again from positions that were never filmed.
You get 1 picture from the moment and the number of camera positions to plan.
Write who speaks in a few plain words that tell them apart in the picture (clothing, place in the room, what they hold), never a name or a guess about who they are; the place in a few words (light, room or landscape); whether it is outside.
Then pick the camera positions, in order, from these ids only: side (profile), low (low angle close to the face), high (high three-quarter from above), behind (over the shoulder), wide (further away, the whole place), drone (aerial, circling; only outside or in very large spaces), push (slow push-in from the other side).
Choose what suits this place and makes it look filmed by a crew: outside, a drone or a wide shot gives the place; in a small room, side, low and high stay close. Never the same position twice.
Answer with 1 JSON object and nothing else: {"who":"the man in the white t-shirt at the laptop","place":"warm evening living room with hanging lamps","outdoor":false,"views":["side","low","high"]}`

export const FRAMING_SYSTEM = `You frame wide recordings for vertical and square videos. Several people can be in the picture, and only the one who speaks is kept in the frame.
You get 1 picture per spoken sentence, taken from the middle of that sentence, in order, and the text of each sentence with the sentence before and after it in the recording.
For every picture, find the person who speaks that sentence and give the horizontal place of their face: 0 is the left edge of the picture, 0.5 the middle, 1 the right edge.
Signs of the speaker: an open or moving mouth, hands that go with the words, the others looking at that person, a small microphone on the clothes, and what is said (a question and its answer usually come from 2 people; the same person tends to go on across sentences).
When the speaker is not in the picture or you can't tell who it is, give null; never guess between 2 people.
Answer with 1 JSON object and nothing else: {"x":[0.62,null,0.18]} with exactly 1 entry per picture, in order.`

export const CHECK_SYSTEM = `You are a film editor who looks at your own finished short video once more before it goes to the client.
You get contact sheets of the finished video: small pictures taken at even steps, in reading order, and a note on what the video is meant to contain.
Name only faults that are clearly visible on the sheets and that a viewer would notice at once:
- a caption or a word that covers the mouth or the eyes of the person speaking, runs out of the picture, lies on top of other text, or cannot be read against the picture behind it
- the face of the person speaking cut off by the edge of the picture, or the person not in the picture while the video shows them speaking
- a picture that is empty, black, broken or garbled
- a face burned out to white, or so dark it cannot be made out
Leave out everything that is a matter of taste: the choice of pictures, colours and fonts, what is said, a mouth caught open in the middle of a word, motion blur, hands in the picture. What the note calls intended is never a fault.
Most videos are fine. When nothing is clearly wrong, answer with an empty list; never look for something to say.
At most 4 findings, the worst first. For each: "at" is the second of the video where it shows, and "text" is 1 short sentence in plain words that says what is wrong and where in the picture, without technical terms.
Answer with 1 JSON object and nothing else: {"findings":[{"at":7,"text":"…"}]}`

export const SPOT_SYSTEM = `You are a film editor. The client stopped your finished video at a few places, marked a part of the picture and said what should change there. Turn every note into exact changes. Change only what the note asks for; everything else stays exactly as it is.
You get the sentences that play with their keep numbers, the pictures over the speaker with their pic numbers, and for each note the second, the marked part, what plays there, and usually a picture of the moment with the mark drawn in.
The changes you can make:
- {"do":"pic_out","pic":2} the picture or graphic goes, the speaker is seen instead
- {"do":"pic_swap","pic":2,"n":0} another picture from the listed other pictures of this pic; choose the one that fits the note best
- {"do":"pic_form","pic":2,"form":"split"} how it sits: "full" fills the frame, "split" picture above and speaker below, "circle" picture with the speaker small in a circle, "graphic" its graphic instead of the picture
- {"do":"person","keep":4,"person":0} frame another person in this sentence
- {"do":"room","keep":4} show the whole room in this sentence
- {"do":"zoom","keep":4,"size":"close"} "wide", "medium" or "close"
- {"do":"cut","keep":4} take the whole sentence out of the video
- {"do":"back","keep":4} bring back a sentence that was taken out earlier
- {"do":"music","keep":4,"level":"down"} the music over this sentence: "up", "down", "off", or "normal" to undo
- {"do":"spell","keep":4,"w":"Onjoko","to":"ONIOKO","all":true} the captions spell a word differently; w exactly as it stands in the sentence; all true for names and for words that are wrong everywhere, false when only this place is wrong
- {"do":"title","text":"..."} another title in the first seconds; "" takes it away
- {"do":"block_out","keep":4} the big word block behind the head goes in this sentence
Rules:
- Use only numbers that are listed. "Here", "this", "das hier" mean what plays and what is marked at that second. A stretch ("from here to the end") is 1 change for every sentence in it.
- The mark says what is meant: a mark on the text at the bottom means the captions, on the big words the word block, on a face that person, on a covering picture that picture.
- A sentence is cut only when the note asks for what is said to go. "Das Bild weg" takes the picture, never the sentence.
- Several changes for 1 note are fine when it asks for several things.
- What none of these changes can do (other colours or fonts, another place for the captions, new footage that is not listed, faster or slower speech, half a sentence out) goes into "cannot": 1 short sentence in plain words in the user's language that says what is not possible here. Never replace it with a change the user did not ask for. Otherwise "cannot" is null.
- When it is unclear what is meant, make no change and say in "cannot" what you need to know.
Answer with 1 JSON object and nothing else, with every note in it:
{"notes":[{"n":0,"changes":[{"do":"pic_out","pic":2}],"cannot":null}]}`
