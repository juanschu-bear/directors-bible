'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { clock, type Measures, type Moment, type MomentKind } from '@/lib/moments/shared'

export type MomentLabels = {
  play: string; playing: string; openAlone: string
  lanes: { moments: string; speech: string; loud: string; picture: string; beat: string }
  kinds: Record<MomentKind, string>
  strength: Record<'1' | '2' | '3', string>
  tempo: string; cut: string; list: string; none: string; range: string
}
type Props = { url: string; poster: string | null; width: number; height: number; measures: Measures; phrases: { from: number; to: number; text: string }[]; moments: Moment[]; labels: MomentLabels }

const pct = (t: number, d: number) => `${Math.max(0, Math.min(100, (t / d) * 100))}%`
/** Loudness as the height of a bar: -45 and below is quiet, -5 is as loud as speech and music get. */
const level = (v: number) => Math.max(0.04, Math.min(1, (v + 45) / 40))
/** Movement as the height of a bar: 0 is a frozen picture, 6 and more is a lot of movement. */
const moving = (v: number) => Math.max(0.03, Math.min(1, v / 6))

/**
 * The reading of 1 clip: the film with its moments beside it and the timeline below it.
 * Every moment is a plain link to that stretch of the film, so it works without JavaScript; with it, a tap plays the stretch right here and stops at its end.
 */
export function MomentStudio({ url, poster, width, height, measures, phrases, moments, labels }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [active, setActive] = useState<string | null>(null)
  const [head, setHead] = useState(0)
  const stopAt = useRef<number | null>(null)
  const d = Math.max(0.1, measures.duration)

  useEffect(() => {
    const v = video.current
    if (!v) return
    const tick = () => {
      setHead(v.currentTime)
      if (stopAt.current !== null && v.currentTime >= stopAt.current) { v.pause(); stopAt.current = null; setActive(null) }
    }
    v.addEventListener('timeupdate', tick)
    return () => v.removeEventListener('timeupdate', tick)
  }, [])

  const play = (m: Moment) => {
    const v = video.current
    if (!v) return false
    v.currentTime = m.from
    stopAt.current = m.to
    setActive(m.id)
    void v.play().catch(() => {})
    return true
  }
  const seek = (t: number) => { const v = video.current; if (!v) return; stopAt.current = null; setActive(null); v.currentTime = t }
  const link = (m: Moment) => `${url}#t=${m.from.toFixed(2)},${m.to.toFixed(2)}`
  const portrait = height > width

  return (
    <div className={`mm-studio${portrait ? ' tall' : ''}`}>
      <div className="mm-tl" style={{ '--head': pct(head, d) } as CSSProperties}>
        <div className="mm-ruler" aria-hidden="true">
          {Array.from({ length: Math.floor(d / (d > 120 ? 30 : 10)) + 1 }, (_, i) => i * (d > 120 ? 30 : 10)).map((t) => <span key={t} style={{ left: pct(t, d) }}>{clock(t)}</span>)}
        </div>
        <div className="mm-lane mm-lane-m"><span className="mm-ln">{labels.lanes.moments}</span>
          <div className="mm-track">
            {moments.map((m) => <button key={m.id} type="button" className={`mm-blk mm-k-${m.kind}${active === m.id ? ' on' : ''}`} style={{ left: pct(m.from, d), width: pct(m.to - m.from, d) }} onClick={() => play(m)} title={`${labels.kinds[m.kind]}: ${m.title}`}><span>{m.title}</span></button>)}
          </div>
        </div>
        {phrases.length > 0 && (
          <div className="mm-lane"><span className="mm-ln">{labels.lanes.speech}</span>
            <div className="mm-track">{phrases.map((p, i) => <span key={i} className="mm-ph" style={{ left: pct(p.from, d), width: pct(p.to - p.from, d) }} title={p.text}></span>)}</div>
          </div>
        )}
        {measures.loudness.length > 0 && (
          <div className="mm-lane"><span className="mm-ln">{labels.lanes.loud}</span>
            <div className="mm-track mm-bars" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * d) }}>
              {measures.loudness.map((v, i) => <i key={i} style={{ '--h': level(v) } as CSSProperties}></i>)}
              {measures.silences.map((s, i) => <span key={i} className="mm-sil" style={{ left: pct(s.from, d), width: pct(s.to - s.from, d) }}></span>)}
            </div>
          </div>
        )}
        <div className="mm-lane"><span className="mm-ln">{labels.lanes.picture}</span>
          <div className="mm-track mm-bars mm-move">
            {measures.motion.map((v, i) => <i key={i} style={{ '--h': moving(v) } as CSSProperties}></i>)}
            {measures.cuts.map((c) => <span key={c} className="mm-cut" style={{ left: pct(c, d) }} title={labels.cut}></span>)}
          </div>
        </div>
        {measures.tempo !== null && measures.beats.length > 0 && (
          <div className="mm-lane"><span className="mm-ln">{labels.lanes.beat}<small>{labels.tempo.replace('{n}', String(measures.tempo))}</small></span>
            <div className="mm-track">{measures.beats.map((b) => <span key={b} className="mm-beat" style={{ left: pct(b, d) }}></span>)}</div>
          </div>
        )}
        <span className="mm-head" aria-hidden="true"></span>
      </div>
      <div className="mm-stage">
        <div className="mm-screen" style={{ aspectRatio: `${width || 16} / ${height || 9}` } as CSSProperties}>
          <video ref={video} src={url} poster={poster ?? undefined} controls playsInline preload="metadata" />
        </div>
        <div className="mm-list" aria-label={labels.list}>
          {moments.length === 0 && <p className="note">{labels.none}</p>}
          {moments.map((m) => (
            <a key={m.id} href={link(m)} target="_blank" rel="noreferrer" className={`mm-card mm-k-${m.kind}${active === m.id ? ' on' : ''}`} onClick={(e) => { if (play(m)) e.preventDefault() }} aria-current={active === m.id ? 'true' : undefined}>
              <span className="mm-card-top">
                <span className="mm-kind">{labels.kinds[m.kind]}</span>
                <span className="mm-time">{labels.range.replace('{a}', clock(m.from)).replace('{b}', clock(m.to))}</span>
                <span className={`mm-str s${m.strength}`} title={labels.strength[String(m.strength) as '1' | '2' | '3']}><i></i><i></i><i></i><span className="sr-only">{labels.strength[String(m.strength) as '1' | '2' | '3']}</span></span>
              </span>
              <b>{m.title}</b>
              {m.line && <q>{m.line}</q>}
              {m.why && <small>{m.why}</small>}
              <span className="mm-go">{active === m.id ? labels.playing : labels.play}</span>
            </a>
          ))}
        </div>
      </div>

    </div>
  )
}

/** The small version on a clip card: where in the clip its moments lie, coloured by kind. */
export function MomentStrip({ duration, moments }: { duration: number; moments: Moment[] }) {
  const d = Math.max(0.1, duration)
  return (
    <span className="mm-strip" aria-hidden="true">
      {moments.map((m) => <i key={m.id} className={`mm-k-${m.kind}`} style={{ left: pct(m.from, d), width: pct(Math.max(m.to - m.from, d * 0.015), d) }}></i>)}
    </span>
  )
}
