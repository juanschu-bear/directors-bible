import Link from 'next/link'
import type { ReactNode } from 'react'
import { MomentStrip, MomentStudio, type MomentLabels } from './MomentStudio'
import { clock, momentCount, phrases, type Moment, type Reading, type Word } from '@/lib/moments/shared'

export type MomentText = MomentLabels & {
  back: string; find: string; again: string; reading: string; queued: string; failed: string; count1: string; count: string; hooks1: string; hooks: string
  notRead: string; readingNote: string; failedNote: string; noVoice: string; noSpeech: string; tall: string; wide: string; square: string; transcript: string; transcriptNote: string
}
export type MomentClip = { id: string; name: string; folder: string; duration: number; width: number; height: number; url: string | null; thumbUrl: string | null }

const n = (one: string, many: string, k: number) => (k === 1 ? one : many.replace('{n}', String(k)))

/** The transcript with the stretches a moment was made from marked in that moment's colour. */
function marked(words: Word[], moments: Moment[]) {
  const out: ReactNode[] = []
  let run: { kind: string; words: string[] } | null = null
  const flush = (key: number) => { if (run) { out.push(<mark key={`m${key}`} className={`mm-k-${run.kind}`}>{run.words.join(' ')}</mark>, ' '); run = null } }
  words.forEach((w, i) => {
    const m = moments.find((x) => w.t >= x.from - 0.02 && w.e <= x.to + 0.02)
    if (m && run?.kind === m.kind) { run.words.push(w.w); return }
    flush(i)
    if (m) run = { kind: m.kind, words: [w.w] }
    else out.push(w.w + ' ')
  })
  flush(words.length)
  return out
}

/**
 * Everything the platform found in 1 clip: what it is about, the moments, and how the clip sounds and moves.
 * `read` starts a reading; it is only offered while none is running.
 */
export function MomentPage({ lang, t, clip, reading, read }: { lang: string; t: MomentText; clip: MomentClip; reading: Reading | null; read: (() => Promise<void>) | null }) {
  const busy = reading?.status === 'queued' || reading?.status === 'reading'
  const ready = reading?.status === 'ready' ? reading : null
  const c = momentCount(ready?.moments ?? [])
  const shape = clip.height > clip.width ? t.tall : clip.height < clip.width ? t.wide : t.square
  const button = read && !busy && <form action={read}><button className={`btn ${ready ? 'ghost' : 'primary'}`} type="submit">{ready ? t.again : t.find}</button></form>
  return (
    <section className="screen mm-page">
      <div className="wrap">
        <Link className="mm-back" href={`/${lang}/material`}><span aria-hidden="true">←</span> {t.back}</Link>
        <div className="mm-top">
          <div>
            <h1>{clip.name}</h1>
            {ready?.summary && <p className="lead">{ready.summary}</p>}
            <div className="mm-facts">
              {clip.folder && <span>{clip.folder}</span>}
              <span>{clock(clip.duration)}</span>
              <span>{shape}</span>
              {ready && <span className="mm-k-punch">{n(t.count1, t.count, c.all)}</span>}
              {ready && c.hooks > 0 && <span className="mm-k-hook">{n(t.hooks1, t.hooks, c.hooks)}</span>}
            </div>
          </div>
          <div className="mm-top-act">{button}</div>
        </div>

        {!reading && <div className="mm-empty"><p>{t.notRead}</p></div>}
        {busy && <div className="mm-empty busy" role="status"><span className="mm-dot" aria-hidden="true"></span><b>{reading?.status === 'queued' ? t.queued : t.reading}</b><p>{t.readingNote}</p></div>}
        {reading?.status === 'failed' && <div className="mm-empty"><b>{t.failed}</b><p>{t.failedNote}</p></div>}

        {ready && ready.measures && clip.url && (
          <>
            {ready.error === 'no_voice_account' && <p className="note">{t.noVoice}</p>}
            {ready.error !== 'no_voice_account' && ready.words.length === 0 && <p className="note">{t.noSpeech}</p>}
            <MomentStudio url={clip.url} poster={clip.thumbUrl} width={clip.width} height={clip.height} measures={ready.measures} phrases={phrases(ready.words)} moments={ready.moments} labels={t} />
            {ready.words.length > 0 && (
              <details className="mm-words">
                <summary>{t.transcript}</summary>
                <p className="note">{t.transcriptNote}</p>
                <p>{marked(ready.words, ready.moments)}</p>
              </details>
            )}
          </>
        )}
      </div>
    </section>
  )
}

/** The line under a clip on the material page: where its moments lie and how far its reading is. */
export function ClipMomentLine({ lang, t, clip, reading, read }: { lang: string; t: Pick<MomentText, 'find' | 'again' | 'reading' | 'queued' | 'failed' | 'count1' | 'count' | 'hooks1' | 'hooks'> & { open: string }; clip: { id: string; duration: number }; reading: Pick<Reading, 'status' | 'moments'> | null; read: (() => Promise<void>) | null }) {
  const href = `/${lang}/material/${clip.id}`
  if (!reading) return <span className="mm-state">{read ? <form action={read}><button type="submit">{t.find}</button></form> : null}</span>
  if (reading.status === 'queued' || reading.status === 'reading') return <span className="mm-state busy" role="status"><span className="mm-dot" aria-hidden="true"></span><Link href={href}>{reading.status === 'queued' ? t.queued : t.reading}</Link></span>
  if (reading.status === 'failed') return <span className="mm-state bad"><span className="mm-dot" aria-hidden="true"></span>{t.failed}{read && <form action={read}><button type="submit">{t.again}</button></form>}</span>
  const c = momentCount(reading.moments)
  return (
    <>
      <MomentStrip duration={clip.duration} moments={reading.moments} />
      <span className="mm-state"><Link href={href}>{n(t.count1, t.count, c.all)}{c.hooks > 0 && `, ${n(t.hooks1, t.hooks, c.hooks)}`}</Link></span>
    </>
  )
}
