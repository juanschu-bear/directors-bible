'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { CUT_STEPS, PACES, STEP_KIND, clock, say, waitBefore, walkMs, type CutEvent, type Lang, type Pace } from '@/lib/cut-events'
import { filmLength, foldRoom } from '@/lib/cut-crew'
import { CrewPanel, CutTable, type CrewLabels } from '@/components/CutCrew'
import type { CutSession } from '@/lib/cut'

export type CutLabels = {
  live: string; done: string; stopped: string; waiting: string; how: string
  steps: string[]; mon: string[]; monCut: string; lanes: string[]
  capTranscript: string; capLog: string; capMaterial: string; capTimeline: string
  hook: string; saved: string; loud: string; norm: string; onNorm: string
  example: string; bpm: string; mixTitle: string; mixLead: string; mixNone: string; full: string; silence: string
  play: string; pause: string; resume: string; again: string; speed: string; position: string; scrub: string
  paces: string[]; realTime: string
  crew: CrewLabels
  watch: string; inGallery: string; toGallery: string; fresh: string; f169: string; f916: string; f11: string
}
type Props = { session: CutSession; initial: CutEvent[]; film?: { url: string; poster: string | null } | null; lang: Lang; t: CutLabels; galleryHref: string }

const POLL_MS = 1500
/** The monitor jumps to a new place in the film at most this often; in between the film simply runs. */
const SEEK_MS = 340
const fill = (s: string, v: Record<string, string | number>) => Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)
const pct = (part: number, whole: number) => `${(whole > 0 ? Math.max(0, Math.min(1, part / whole)) * 100 : 0).toFixed(3)}%`
const bg = (url: string | null): CSSProperties | undefined => (url ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined)
const noop = () => () => {}

/** The film itself in the monitor: it jumps to the second the table works on and runs from there, without sound. */
function Scrub({ url, poster, at, seq, run }: { url: string; poster: string | null; at: number; seq: number; run: boolean }) {
  const ref = useRef<HTMLVideoElement>(null), last = useRef(0)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    const go = () => { last.current = performance.now(); v.currentTime = at; if (run) void v.play().catch(() => {}) }
    const wait = SEEK_MS - (performance.now() - last.current)
    if (wait <= 0) return go()
    const id = setTimeout(go, wait)
    return () => clearTimeout(id)
  }, [at, seq, run])
  useEffect(() => { if (!run) ref.current?.pause() }, [run])
  return <video ref={ref} className="dc-mf on dc-scrubv" src={url} poster={poster ?? undefined} muted playsInline preload="auto" />
}

/** Several pictures in the monitor play through like the cut itself. */
function Reel({ frames, every = 640 }: { frames: string[]; every?: number }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (frames.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => setI((n) => (n + 1) % frames.length), every)
    return () => clearInterval(id)
  }, [frames.length, every])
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
  const [pace, setPace] = useState<Pace>('fast')
  const stage = useRef<HTMLDivElement>(null), flown = useRef(0)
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
    // A burst is spread over the time until the next one, so the table keeps moving instead of jumping once.
    const id = setTimeout(() => setArrived((n) => n + 1), Math.max(45, Math.min(260, POLL_MS / behind)))
    return () => clearTimeout(id)
  }, [arrived, events.length])

  // Playback: 1 event after the other, in the rhythm of the real cut.
  useEffect(() => {
    if (!playing || pos === null) return
    if (pos >= events.length) {
      const id = setTimeout(() => { setPlaying(false); setPos(null) }, 0)
      return () => clearTimeout(id)
    }
    const id = setTimeout(() => setPos((p) => (p === null ? p : p + 1)), waitBefore(events, pos, pace))
    return () => clearTimeout(id)
  }, [playing, pos, pace, events])

  const shown = pos ?? Math.min(arrived, events.length)
  const room = useMemo(() => foldRoom(events, shown), [events, shown])
  const s = room.state
  const stepIndex = s.step ? CUT_STEPS.indexOf(s.step) : -1
  const finished = !live && pos === null && state === 'done'
  const total = filmLength(s)
  const voiceLen = s.voice?.duration ?? 0
  const n = (v: number, digits = 1) => v.toLocaleString(lang, { maximumFractionDigits: digits, minimumFractionDigits: 0 })
  const db = (v: number) => (v === 0 ? '0 dB' : `${v > 0 ? '+' : '−'}${n(Math.abs(v))} dB`)
  const monitorFrame = s.monitor.frames.length > 0 ? s.monitor.frames[0] : s.monitor.frame
  const format = s.delivered ? ({ '16:9': t.f169, '9:16': t.f916, '1:1': t.f11 }[s.delivered.format] ?? s.delivered.format) : ''
  const pill = live ? t.live : state === 'done' ? t.done : t.stopped
  const beat = s.music?.bpm ? (60 / s.music.bpm / total) * 100 : 0
  // The directors walk as fast as the events come: in a playback at its pace, live faster while a burst is still arriving.
  const ms = walkMs(pos !== null ? pace : events.length - arrived > 6 ? 'fast' : 'real')
  const spent = shown > 0 ? events[Math.min(shown, events.length) - 1].t : 0
  const took = events.length > 0 ? events[events.length - 1].t : 0
  const scrub = film !== null && pos !== null && room.head !== null && !s.sheet && !s.delivered
  const pic = s.pic

  // A clip that goes onto the table flies there from its place in the film store.
  useEffect(() => {
    const root = stage.current, n = pic.length, before = flown.current
    flown.current = n
    const b = pic[n - 1]
    if (!root || n !== before + 1 || !b?.frame || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const tile = [...root.querySelectorAll<HTMLElement>('.dcx-shelf li')].find((li) => (b.clip !== null && li.dataset.clip === b.clip) || li.dataset.frame === b.frame)
    const block = root.querySelector<HTMLElement>(`.dcx-strip.film .dcx-in > :nth-child(${n})`)
    if (!tile || !block) return
    const a = tile.getBoundingClientRect(), z = block.getBoundingClientRect(), o = root.getBoundingClientRect()
    const dx = z.left + z.width / 2 - (a.left + a.width / 2), dy = z.top + z.height / 2 - (a.top + a.height / 2)
    const ghost = document.createElement('i')
    ghost.className = 'dcx-fly'
    Object.assign(ghost.style, { left: `${a.left - o.left}px`, top: `${a.top - o.top}px`, width: `${a.width}px`, height: `${a.height}px`, backgroundImage: tile.style.backgroundImage })
    root.appendChild(ghost)
    const fly = ghost.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * .5}px,${dy * .28 - 46}px) scale(1.3) rotate(-7deg)`, opacity: 1, offset: .42 },
      { transform: `translate(${dx}px,${dy}px) scale(${Math.max(.34, Math.min(1, z.width / a.width))})`, opacity: .15 },
    ], { duration: ms * 2.4, easing: 'cubic-bezier(.3,.7,.2,1)' })
    fly.onfinish = fly.oncancel = () => ghost.remove()
  }, [pic, ms])

  const started = hydrated ? new Date(session.startedAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' }) : ''

  function toggle() {
    setWatching(false)
    if (playing) return setPlaying(false)
    if (pos === null || pos >= events.length) setPos(0)
    setPlaying(true)
  }

  return (
    <div className="dc" data-live={live || undefined} style={{ '--dcx-ms': `${ms}ms` } as CSSProperties}>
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

      {!live && events.length > 1 && (
        <div className="dc-play panel">
          <button type="button" className="btn primary" aria-pressed={playing} onClick={toggle}>{playing ? t.pause : pos !== null && pos < events.length ? t.resume : t.play}</button>
          <label className="dc-scrub">
            <span className="sr-only">{t.scrub}</span>
            <input type="range" min={0} max={events.length} value={shown} onChange={(e) => { setPlaying(false); const v = Number(e.target.value); setPos(v >= events.length ? null : v) }} />
          </label>
          <span className="dc-pos"><b>{fill(t.position, { i: shown, n: events.length })}</b>{fill(t.realTime, { x: clock(spent), y: clock(took) })}</span>
          <span className="dc-speed" role="group" aria-label={t.speed}>
            {PACES.map((x, i) => <button type="button" key={x} aria-pressed={pace === x} onClick={() => setPace(x)}>{t.paces[i]}</button>)}
          </span>
        </div>
      )}

      <div className="dc-stage" ref={stage}>
        <div className="dcx-top">
          <div className="dc-glass dcx-shelf">
            <div className="dcx-head lk lk-pic"><b>{t.crew.shelf}</b><span>{fill(t.capMaterial, { n: s.clips.length })}</span></div>
            <ul>{s.clips.map((c) => <li key={c.key} data-clip={c.key} data-frame={c.frame ?? undefined} className={s.pic.some((b) => (b.clip !== null && b.clip === c.key) || b.frame === c.frame) ? 'used' : undefined} style={bg(c.frame)} />)}</ul>
          </div>
          <div className="dc-moncol">
            <div className="dc-glow" style={bg(monitorFrame)} aria-hidden="true"></div>
            <div className="dc-monitor">
              {scrub && film ? <Scrub url={film.url} poster={film.poster} at={room.head ?? 0} seq={room.headSeq} run={playing} />
                : s.monitor.frames.length > 0 ? <Reel key={s.monitor.frames.join('|')} frames={s.monitor.frames} every={ms < 300 ? 150 : 640} /> : s.monitor.frame ? <i key={s.monitor.frame} className="dc-mf on" style={bg(s.monitor.frame)} /> : null}
              {!scrub && s.monitor.card && s.monitor.frames.length === 0 && !s.monitor.frame && <div className="dc-card" key={s.monitor.card}>{s.monitor.card}</div>}
              {room.head !== null && !s.sheet && !s.delivered && <span className="dc-tc">{clock(room.head)}<i>{clock(total)}</i></span>}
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
              {stepIndex >= 0 && <span className="dc-ml" key={stepIndex}>{s.step === 'check' && !s.sheet ? t.monCut : t.mon[stepIndex]}</span>}
            </div>
          </div>
          <CrewPanel crew={room.crew} last={room.last} lang={lang} t={t.crew} />
        </div>

        <p className="dc-cap dcx-tlcap">{fill(t.capTimeline, { x: clock(total) })}</p>
        <CutTable s={s} crew={room.crew} last={room.last} trail={room.trail} head={room.head} total={total} beat={beat} lang={lang} lanes={t.lanes} t={t.crew}
          musicLabel={s.music ? [s.music.example ? t.example : '', say(s.music.name, lang), s.music.bpm ? fill(t.bpm, { n: Math.round(s.music.bpm) }) : ''].filter(Boolean).join(' · ') : ''}
          sweep={s.step === 'deliver' && s.monitor.frames.length > 0 ? shown : null} />

        <div className="dcx-under">
          <div className="dc-glass">
            <p className="dc-cap lk lk-voice">{t.capTranscript}</p>
            <div className="dc-wv">
              {s.voice && <div className="dc-bars">{s.voice.peaks.map((h, i) => <i key={i} style={{ height: `${Math.round(h * 100)}%` }} />)}</div>}
              {s.gaps.map(([a, b], i) => <b key={i} className={`dc-gap${s.tightened !== null || s.gone.includes(i) ? ' cut' : ''}`} style={{ left: pct(a, voiceLen), width: `max(2px, ${pct(b - a, voiceLen)})` }} />)}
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

    </div>
  )
}
