'use client'

import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { CUT_STEPS, STEP_KIND, clock, foldCut, mixPath, say, waitBefore, type CutEvent, type Lang } from '@/lib/cut-events'
import type { CutSession } from '@/lib/cut'

export type CutLabels = {
  live: string; done: string; stopped: string; waiting: string; how: string
  steps: string[]; mon: string[]; lanes: string[]
  capTranscript: string; capLog: string; capMaterial: string; capTimeline: string
  hook: string; saved: string; loud: string; norm: string; onNorm: string
  example: string; bpm: string; mixTitle: string; mixLead: string; mixNone: string; full: string; silence: string
  play: string; pause: string; resume: string; again: string; speed: string; position: string; scrub: string
  watch: string; inGallery: string; toGallery: string; fresh: string; f169: string; f916: string; f11: string
}
type Props = { session: CutSession; initial: CutEvent[]; film?: { url: string; poster: string | null } | null; lang: Lang; t: CutLabels; galleryHref: string }

const POLL_MS = 1500
const SPEEDS = [1, 2, 4] as const
const fill = (s: string, v: Record<string, string | number>) => Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)
const pct = (part: number, whole: number) => `${(whole > 0 ? Math.max(0, Math.min(1, part / whole)) * 100 : 0).toFixed(3)}%`
const bg = (url: string | null): CSSProperties | undefined => (url ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined)
const noop = () => () => {}

/** Several pictures in the monitor play through like the cut itself. */
function Reel({ frames }: { frames: string[] }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (frames.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => setI((n) => (n + 1) % frames.length), 640)
    return () => clearInterval(id)
  }, [frames.length])
  return <>{frames.map((f, n) => <i key={n} className={`dc-mf${n === i ? ' on' : ''}`} style={bg(f)} />)}</>
}

export function CutStage({ session, initial, film = null, lang, t, galleryHref }: Props) {
  const router = useRouter()
  const [watching, setWatching] = useState(false)
  const [events, setEvents] = useState(initial)
  const [state, setState] = useState(session.state)
  // null follows the newest event; a number is a position in the playback.
  const [pos, setPos] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1)
  // A live cut reports in bursts. The page lets each event arrive on its own, so it reads as work and not as a jump.
  const [arrived, setArrived] = useState(initial.length)
  const hydrated = useSyncExternalStore(noop, () => true, () => false)
  const live = state === 'live'
  const last = events.length > 0 ? events[events.length - 1].seq : 0

  // While the cut runs, the page asks for what is new. It stops by itself once the cut has ended.
  useEffect(() => {
    if (!live) return
    let busy = false
    const id = setInterval(async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const r = await fetch(`/api/cut/${session.id}?after=${last}`, { cache: 'no-store' })
        if (r.ok) {
          const next = (await r.json()) as { session: CutSession; events: CutEvent[] }
          if (next.events.length > 0) setEvents((old) => [...old, ...next.events.filter((e) => e.seq > (old.length > 0 ? old[old.length - 1].seq : 0))])
          setState(next.session.state)
          // The cut has ended: fetch the page once more, so the finished film is there to watch.
          if (next.session.state !== 'live') router.refresh()
        }
      } catch { /* the next round tries again */ } finally { busy = false }
    }, POLL_MS)
    return () => clearInterval(id)
  }, [live, last, session.id, router])

  useEffect(() => {
    if (arrived >= events.length) return
    const behind = events.length - arrived
    const id = setTimeout(() => setArrived((n) => n + 1), behind > 25 ? 60 : 260)
    return () => clearTimeout(id)
  }, [arrived, events.length])

  // Playback: 1 event after the other, in the rhythm of the real cut.
  useEffect(() => {
    if (!playing || pos === null) return
    if (pos >= events.length) {
      const id = setTimeout(() => { setPlaying(false); setPos(null) }, 0)
      return () => clearTimeout(id)
    }
    const id = setTimeout(() => setPos((p) => (p === null ? p : p + 1)), waitBefore(events, pos, speed))
    return () => clearTimeout(id)
  }, [playing, pos, speed, events])

  const shown = pos ?? Math.min(arrived, events.length)
  const s = useMemo(() => foldCut(events, shown), [events, shown])
  const stepIndex = s.step ? CUT_STEPS.indexOf(s.step) : -1
  const finished = !live && pos === null && state === 'done'
  const total = s.duration > 0 ? s.duration : Math.max(1, ...s.pic.map((b) => b.at + b.dur))
  const voiceLen = s.voice?.duration ?? 0
  const n = (v: number, digits = 1) => v.toLocaleString(lang, { maximumFractionDigits: digits, minimumFractionDigits: 0 })
  const db = (v: number) => (v === 0 ? '0 dB' : `${v > 0 ? '+' : '−'}${n(Math.abs(v))} dB`)
  const monitorFrame = s.monitor.frames.length > 0 ? s.monitor.frames[0] : s.monitor.frame
  const format = s.delivered ? ({ '16:9': t.f169, '9:16': t.f916, '1:1': t.f11 }[s.delivered.format] ?? s.delivered.format) : ''
  const pill = live ? t.live : state === 'done' ? t.done : t.stopped
  const cols = Math.min(Math.max(s.clips.length, 12), 24)
  const beat = s.music?.bpm ? (60 / s.music.bpm / total) * 100 : 0
  const started = hydrated ? new Date(session.startedAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' }) : ''

  function toggle() {
    setWatching(false)
    if (playing) return setPlaying(false)
    if (pos === null || pos >= events.length) setPos(0)
    setPlaying(true)
  }

  return (
    <div className="dc" data-live={live || undefined}>
      <div className="dc-head">
        <div className="dc-brand"><i></i><div><h1>Director&apos;s Cut</h1><p>{session.title}{started && <span> · <time dateTime={session.startedAt}>{started}</time></span>}</p></div></div>
        <div className={`dc-live is-${live ? 'live' : state}`} role="status"><b><i className="dc-dot"></i></b>{pill}</div>
      </div>
      <p className="dc-how">{t.how}</p>

      <ol className="dc-steps">
        {t.steps.map((label, i) => (
          <li key={label} className={`dc-st lk-${STEP_KIND[CUT_STEPS[i]] ?? 'pic'}${finished || i < stepIndex ? ' done' : i === stepIndex ? ' on' : ''}`} aria-current={!finished && i === stepIndex ? 'step' : undefined}><span>{i + 1}</span>{label}</li>
        ))}
      </ol>

      <div className="dc-stage">
        <div className="dc-top">
          <div className="dc-moncol">
            <div className="dc-glow" style={bg(monitorFrame)} aria-hidden="true"></div>
            <div className="dc-monitor">
              {s.monitor.frames.length > 0 ? <Reel key={s.monitor.frames.join('|')} frames={s.monitor.frames} /> : s.monitor.frame ? <i key={s.monitor.frame} className="dc-mf on" style={bg(s.monitor.frame)} /> : null}
              {s.monitor.card && s.monitor.frames.length === 0 && !s.monitor.frame && <div className="dc-card" key={s.monitor.card}>{s.monitor.card}</div>}
              {s.sheet && (
                <div className="dc-sheet">
                  {s.sheet.map((f, i) => <i key={i} className={`dc-sh${f.mark ? ` ${f.mark}` : ''}`} style={bg(f.frame)} />)}
                </div>
              )}
              {events.length === 0 && <div className="dc-card dc-wait">{t.waiting}</div>}
              {film && !live && pos === null && (watching
                ? <video className="dc-film-play" src={film.url} poster={film.poster ?? undefined} controls autoPlay playsInline />
                : <button type="button" className="dc-watch" onClick={() => setWatching(true)}><span aria-hidden="true"></span>{t.watch}</button>)}
              {s.busy && <div className="dc-busy">{say(s.busy, lang)}<i></i></div>}
              {stepIndex >= 0 && <span className="dc-ml" key={stepIndex}>{t.mon[stepIndex]}</span>}
            </div>
            {s.clips.length > 0 && (<>
              <div className="dc-film"><ul style={{ '--n': cols, '--nm': Math.ceil(cols / 2) } as CSSProperties}>
                {s.clips.map((c) => <li key={c.key} className="dc-fr" style={bg(c.frame)} />)}
              </ul></div>
              <p className="dc-cap lk lk-pic">{fill(t.capMaterial, { n: s.clips.length })}</p>
            </>)}
          </div>

          <div className="dc-glass">
            <p className="dc-cap lk lk-voice">{t.capTranscript}</p>
            <div className="dc-wv">
              {s.voice && <div className="dc-bars">{s.voice.peaks.map((h, i) => <i key={i} style={{ height: `${Math.round(h * 100)}%` }} />)}</div>}
              {s.gaps.map(([a, b], i) => <b key={i} className={`dc-gap${s.tightened !== null ? ' cut' : ''}`} style={{ left: pct(a, voiceLen), width: `max(2px, ${pct(b - a, voiceLen)})` }} />)}
              {s.tightened !== null && <span className="dc-saved">{fill(t.saved, { x: n(s.tightened) })}</span>}
            </div>
            <ol className="dc-sents">
              {s.sentences.map((x, i) => (
                <li key={i} className={`dc-sn u${x.use ?? 'n'}`}><span>{Math.floor(x.t / 60)}:{(x.t % 60).toFixed(1).padStart(4, '0')}</span><p lang="en">{x.text}</p>{x.use === 2 && <em>{t.hook}</em>}</li>
              ))}
            </ol>
          </div>

          <div className="dc-glass">
            <p className="dc-cap">{t.capLog}</p>
            <ol className="dc-log" aria-live={live ? 'polite' : undefined}>
              {s.log.slice(-40).map((l) => <li key={l.seq} className={`lk-${STEP_KIND[l.step]}`}>{say(l.text, lang)}</li>)}
            </ol>
            <div className="dc-meterrow">
              <span>{t.loud}</span>
              <div className="dc-meter"><i style={{ width: s.loudness ? `${Math.max(6, Math.min(100, 80 + (s.loudness.lufs - s.loudness.target) * 4))}%` : '0%' }}></i><b></b><u>{t.norm}</u></div>
            </div>
            {s.loudness && <p className="dc-cap dc-lufs">{Math.abs(s.loudness.lufs - s.loudness.target) <= 1 ? t.onNorm : ''} {`${n(s.loudness.lufs)} LUFS`}</p>}
          </div>
        </div>

        <div className="dc-deckwrap">
          <div className="dc-deck">
            <p className="dc-cap">{fill(t.capTimeline, { x: clock(total) })}</p>
            <div className="dc-tl">
              {beat > 0 && <div className={`dc-beats${s.snapped ? ' snapped' : ''}`} style={{ backgroundImage: `repeating-linear-gradient(90deg,rgba(210,168,90,.9) 0 1px,transparent 1px ${beat.toFixed(4)}%)` }}></div>}
              <div className="dc-row lk-pic"><span>{t.lanes[0]}</span><div className={`dc-lane${s.snapped ? ' snap' : ''}`}>
                {s.pic.map((b, i) => (
                  <i key={i} className={`dc-bk${b.frame ? '' : ' card'}${b.mark ? ` ${b.mark}` : ''}`} style={{ left: pct(b.at, total), width: pct(b.dur, total), ...bg(b.frame) }}>{!b.frame && b.card && <s>{b.card.trim().slice(0, 1)}</s>}</i>
                ))}
              </div></div>
              <div className="dc-row lk-sound"><span>{t.lanes[1]}</span><div className="dc-lane s">
                {s.sound.map((b, i) => <i key={i} className="dc-bk spk" style={{ left: pct(b.at, total), width: pct(b.dur, total) }} />)}
              </div></div>
              <div className="dc-row lk-voice"><span>{t.lanes[2]}</span><div className="dc-lane s">
                {s.narr.map((b, i) => <i key={i} className="dc-bk voi" style={{ left: pct(b.at, total), width: pct(b.dur, total) }} />)}
              </div></div>
              <div className="dc-row lk-music"><span>{t.lanes[3]}</span><div className="dc-musicwrap">
                <div className="dc-lane m">
                  {s.mix.length > 0 && <svg className="dc-env" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d={mixPath(s.mix, total)} /></svg>}
                  {s.music && <span className="dc-muslabel">{[s.music.example ? t.example : '', say(s.music.name, lang), s.music.bpm ? fill(t.bpm, { n: Math.round(s.music.bpm) }) : ''].filter(Boolean).join(' · ')}</span>}
                </div>
                {s.peak && <b className={`dc-peak${s.peak.t / total > 0.62 ? ' end' : ''}`} style={s.peak.t / total > 0.62 ? { right: pct(total - s.peak.t, total) } : { left: pct(s.peak.t, total) }}>{say(s.peak.label, lang)}</b>}
              </div></div>
              {s.step === 'deliver' && s.monitor.frames.length > 0 && <div className="dc-phwrap"><b className="dc-ph" key={shown}></b></div>}
            </div>
          </div>
        </div>

        <div className="dc-glass dc-mix">
          <div className="dc-mixhead lk-music"><h2>{t.mixTitle}</h2><p>{t.mixLead}</p></div>
          {s.moves.length === 0 ? <p className="dc-cap">{t.mixNone}</p> : (
            <ol>
              {s.moves.map((m, i) => (
                <li key={i} className={m.db > 0 ? 'up' : m.db < 0 ? 'down' : 'flat'}>
                  <span className="dc-when">{clock(m.from)} – {clock(m.to)}</span>
                  <b>{m.db === 0 ? t.full : m.db <= -40 ? t.silence : db(m.db)}</b>
                  <i aria-hidden="true"><u style={{ height: `${Math.max(4, Math.min(100, 82 + m.db * 4.5))}%` }}></u></i>
                  <p>{say(m.why, lang)}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      {s.delivered && (
        <a className="dc-res" href={s.delivered.variantId ? `${galleryHref}#v-${s.delivered.variantId}` : galleryHref}>
          <i style={bg(s.delivered.frame)}></i>
          <div><h3>{s.delivered.title}</h3><p>{[clock(s.delivered.duration), format, t.inGallery].filter(Boolean).join(' · ')}</p></div>
          <b>{t.toGallery}</b>
        </a>
      )}

      {!live && events.length > 1 && (
        <div className="dc-play panel">
          <button type="button" className="btn primary" aria-pressed={playing} onClick={toggle}>{playing ? t.pause : pos !== null && pos < events.length ? t.resume : t.play}</button>
          <label className="dc-scrub">
            <span className="sr-only">{t.scrub}</span>
            <input type="range" min={0} max={events.length} value={shown} onChange={(e) => { setPlaying(false); const v = Number(e.target.value); setPos(v >= events.length ? null : v) }} />
          </label>
          <span className="dc-pos">{fill(t.position, { i: shown, n: events.length })}</span>
          <span className="dc-speed" role="group" aria-label={t.speed}>
            {SPEEDS.map((x) => <button type="button" key={x} aria-pressed={speed === x} onClick={() => setSpeed(x)}>{x}×</button>)}
          </span>
        </div>
      )}
    </div>
  )
}
