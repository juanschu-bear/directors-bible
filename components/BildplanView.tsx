'use client'

import Link from 'next/link'
import { useState, useTransition, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { changePictureAction, cutAgain, generateGap, quoteGap, type PlanResult } from '@/app/[lang]/gallery/plan/actions'
import type { Bildplan, PlanRow, PlanSource } from '@/lib/orders/bildplan'
import type { PictureForm } from '@/lib/orders/shared'

type T = Record<string, string>
type Run = (fn: () => Promise<PlanResult>) => void
const COLOR: Record<PlanSource | 'speaker', string> = { med: 'brass', same: 'teal', free: 'slate', graf: 'lime', gap: 'coral', gen: 'coral', speaker: 'muted' }
const BEAT_COLORS = ['teal', 'coral', 'brass', 'slate']
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const fill = (s: string, map: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(map[k] ?? ''))
const tint = (c: string) => ({ '--c': `var(--${c})`, '--cb': `var(--${c}bg)` }) as CSSProperties

function Source({ s, t, folder }: { s: PlanSource | 'speaker'; t: T; folder?: string | null }) {
  const name = { med: t.sMed, same: t.sSame, free: t.sFree, graf: t.sGraf, gap: t.sGap, gen: t.sGen, speaker: t.sSpeaker }[s]
  return <span className={`bp-src${s === 'speaker' ? ' spk' : ''}`} style={tint(COLOR[s])}><i aria-hidden="true" />{name}{folder ? <span className="sub"> · {folder}</span> : null}</span>
}

function GraphicTile({ r }: { r: PlanRow }) {
  if (!r.graphic) return <div className="bp-thumb empty" />
  return (
    <div className={`bp-thumb gfx t-${r.graphic.type}`} aria-hidden="true">
      <b>{r.graphic.type === 'quote' ? `„${r.graphic.text}“` : r.graphic.text}</b>
      {r.graphic.sub && <small>{r.graphic.sub}</small>}
    </div>
  )
}

function Row({ r, plan, t, run, busy }: { r: PlanRow; plan: Bildplan; t: T; run: Run; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const [quote, setQuote] = useState<{ jobId: string; credits: number; priceKnown: boolean } | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [qErr, setQErr] = useState<string | null>(null)
  const gap = r.source === 'gap'
  const lock = busy || !plan.editable || !!r.job
  const forms: { f: PictureForm | 'none'; label: string }[] = [
    { f: 'none', label: t.fNone }, { f: 'full', label: t.fFull }, { f: 'split', label: t.fSplit }, { f: 'circle', label: t.fCircle },
    ...(r.graphic ? [{ f: 'graphic' as const, label: t.fGraphic }] : []),
  ]
  const formName = r.form === 'graphic' ? t.fGraphic : forms.find((x) => x.f === r.form)?.label ?? t.fFull
  const pickForm = (f: PictureForm | 'none') => run(() => changePictureAction(plan.variantId, r.pic, f === 'none' ? { kind: 'remove' } : { kind: 'form', form: f }))
  const askPrice = async () => {
    setQuoting(true); setQErr(null)
    const q = await quoteGap(plan.variantId, r.pic)
    setQuoting(false)
    if (q.ok) setQuote({ jobId: q.jobId, credits: q.credits, priceKnown: q.priceKnown })
    else setQErr(q.code === 'model_catalog_stale' ? t.stale : t.failed)
  }
  return (
    <article className={`bp-beat${gap ? ' gap' : ''}`} id={`bp-${r.pic}`} style={tint(COLOR[r.source])}>
      <div className="bp-when"><b>{clock(r.at)}</b><span>{fill(t.until, { t: clock(r.to) })}</span><em className="bp-form">{gap ? t.sGap : formName}</em></div>
      <div className="bp-say">
        {r.quote && <q>{r.quote}</q>}
        <p className="bp-idea"><span>{t.idea}</span>{r.idea}</p>
        {r.why && <p className="bp-why">{r.why}</p>}
        {r.credit && <p className="bp-credit"><a href={r.credit.url} target="_blank" rel="noreferrer">{fill(t.credit, { name: r.credit.name })}</a></p>}
        {open && (
          <div className="bp-alts">
            <p className="bp-alts-h">{t.others}</p>
            {r.alts.length === 0 && !r.graphic && <p className="bp-why">{t.noOthers}</p>}
            <div className="bp-altrow">
              {r.alts.map((a) => (
                <button key={`${a.clipId}-${a.n}`} type="button" className="bp-alt" disabled={lock} onClick={() => run(() => changePictureAction(plan.variantId, r.pic, { kind: 'alt', n: a.n }))}>
                  {a.thumb ? <img src={a.thumb} alt="" loading="lazy" /> : <span className="bp-ph" />}
                  <Source s={a.source} t={t} />
                  {a.name && <span className="bp-alt-name">{a.name}</span>}
                </button>
              ))}
              {r.graphic && r.form !== 'graphic' && (
                <button type="button" className="bp-alt" disabled={lock} onClick={() => run(() => changePictureAction(plan.variantId, r.pic, { kind: 'graphic' }))}>
                  <GraphicTile r={r} />
                  <Source s="graf" t={t} />
                  <span className="bp-alt-name">{t.useGraphic}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="bp-pick">
        {r.thumb ? <img className="bp-thumb" src={r.thumb} alt="" loading="lazy" /> : gap && !r.graphic ? <div className="bp-thumb empty"><span>{t.noFootage}</span></div> : <GraphicTile r={r} />}
        <Source s={r.source} t={t} folder={r.source === 'med' ? r.folder : null} />
      </div>
      {gap ? (
        <div className="bp-decide">
          {r.job ? <p className="bp-busy" role="status">{t.generating}</p> : (
            <>
              <p><b>{t.gapTitle}</b> {t.gapText}</p>
              {!quote && (
                <div className="bp-btns">
                  <button type="button" className="btn primary" disabled={lock || quoting} aria-busy={quoting} onClick={askPrice}>{quoting ? t.quoting : t.generate}</button>
                  {r.graphic && <button type="button" className="btn ghost" disabled={lock} onClick={() => run(() => changePictureAction(plan.variantId, r.pic, { kind: 'graphic' }))}>{t.useGraphic}</button>}
                </div>
              )}
              {quote && (
                <div className="bp-btns">
                  <button type="button" className="btn primary" disabled={lock} onClick={() => run(() => generateGap(plan.variantId, r.pic, quote.jobId, quote.credits))}>{fill(t.confirm, { c: quote.credits })}</button>
                  <button type="button" className="btn ghost" onClick={() => setQuote(null)}>{t.cancel}</button>
                </div>
              )}
              {quote && !quote.priceKnown && <p className="bp-cost">{t.priceUnknown}</p>}
              {qErr && <p className="bp-cost bad" role="alert">{qErr}</p>}
            </>
          )}
        </div>
      ) : (
        <div className="bp-acts">
          <button type="button" className="btn ghost sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t.swapClose : t.swap}</button>
          <div className="bp-seg" role="group" aria-label={t.formLabel}>
            {forms.map(({ f, label }) => {
              const on = f === r.form
              return <button key={f} type="button" className={on ? 'on' : ''} aria-pressed={on} disabled={lock || on} onClick={() => pickForm(f)}>{label}</button>
            })}
          </div>
        </div>
      )}
    </article>
  )
}

export function BildplanView({ plan, t, lang }: { plan: Bildplan; t: T; lang: string }) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const errorText = (code: string) => (code === 'order_busy' ? t.busy : code === 'model_catalog_stale' ? t.stale : code === 'order_running' ? t.running : code === 'order_rendering' ? t.recutting : t.failed)
  const run: Run = (fn) => start(async () => {
    const r = await fn()
    setNote(r.ok ? { text: t.saved } : { text: errorText(r.code), bad: true })
    router.refresh()
  })
  const total = plan.track.at(-1)?.to ?? plan.duration
  const gaps = plan.rows.filter((r) => r.source === 'gap' && !r.job)
  const free = plan.rows.some((r) => r.source === 'free')
  const beats = plan.beats.length ? plan.beats : [{ name: '', from: 0, to: total }]
  const pct = (s: number) => `${((s / Math.max(total, 0.1)) * 100).toFixed(2)}%`
  return (
    <section className="screen bp" id="bildplan">
      <div className="wrap">
        <div className="bp-top">
          <nav className="bp-crumbs" aria-label={t.back}><Link href={`/${lang}/gallery#v-${plan.variantId}`}>{t.back}</Link><span aria-hidden="true">›</span><b>{plan.title} · {plan.format} · {Math.round(plan.duration)} s</b></nav>
          <div className="bp-topbtns">
            {plan.video && <a className="btn ghost" href="#bp-video">{t.watch}</a>}
            <button type="button" className="btn primary" disabled={!plan.changed || plan.rendering || busy || !plan.editable} aria-busy={plan.rendering} onClick={() => run(() => cutAgain(plan.variantId))}>{plan.rendering ? t.recutting : t.recut}</button>
          </div>
        </div>
        {note && <p className={`bp-note${note.bad ? ' bad' : ''}`} role="status">{note.text}</p>}

        <div className="bp-hero">
          <div className="bp-phone">
            {plan.video ? <video id="bp-video" src={plan.video} poster={plan.thumb ?? undefined} controls playsInline preload="metadata" /> : plan.thumb ? <img src={plan.thumb} alt={t.preview} /> : null}
          </div>
          <div className="bp-head">
            <h1>{t.title}</h1>
            <p className="bp-sub">„{plan.title}“</p>
            {plan.about && (
              <div className="bp-about">
                <span className="lab">{t.about}</span>
                <p>{plan.about}</p>
                <p className="read">{fill(t.read, { m: clock(plan.read), b: plan.beats.length, n: plan.rows.length })}</p>
              </div>
            )}
            {plan.track.length > 0 && (
              <div className="bp-track">
                <div className="bp-arcs">{plan.beats.map((b, i) => <span key={b.name + i} className="bp-arc" style={{ left: pct(b.from), width: pct(b.to - b.from), ...tint(BEAT_COLORS[i % 4]) }}><b>{b.name}</b></span>)}</div>
                <div className="bp-bar">{plan.track.map((s, i) => <span key={i} className={`bp-seg-t${s.source === 'speaker' ? ' spk' : s.source === 'gap' ? ' gapseg' : ''}`} style={{ left: pct(s.from), width: pct(s.to - s.from), ...tint(COLOR[s.source]) }} />)}</div>
                <div className="bp-ticks">{[0, 0.25, 0.5, 0.75].map((f) => <span key={f} style={{ left: `${f * 100}%` }}>{clock(total * f)}</span>)}</div>
              </div>
            )}
            <div className="bp-legend">{(['med', 'same', 'free', 'graf', 'gap', 'speaker'] as const).map((s) => <Source key={s} s={s} t={t} />)}</div>
            {!plan.editable && plan.rows.length > 0 && <p className="bp-alert" role="status">{plan.rendering ? t.recutting : t.running}</p>}
            {plan.changed && !plan.rendering && <p className="bp-alert c">{t.changed}</p>}
            {gaps.length > 0 && (
              <div className="bp-alert gap">
                <p><b>{gaps.length === 1 ? fill(t.gapsOne, { t: clock(gaps[0].at) }) : fill(t.gapsMany, { n: gaps.length })}</b> {t.gapsNote}</p>
                <a className="btn ghost sm" href={`#bp-${gaps[0].pic}`}>{t.toGap}</a>
              </div>
            )}
            {plan.rows.length === 0 && <p className="bp-alert">{plan.about ? t.noPictures : t.noPlan}</p>}
          </div>
        </div>

        {beats.map((b, i) => {
          const rows = plan.rows.filter((r) => r.beat === i)
          if (!rows.length) return null
          return (
            <section key={b.name + i} className="bp-part" style={tint(BEAT_COLORS[i % 4])}>
              {b.name && <header><span className="n">{i + 1}</span><h2>{b.name}</h2><span className="span">{clock(b.from)} {fill(t.until, { t: clock(b.to) })}</span></header>}
              {rows.map((r) => <Row key={r.pic} r={r} plan={plan} t={t} run={run} busy={busy} />)}
            </section>
          )
        })}
        {free && <p className="bp-creditnote">{t.creditNote}</p>}
      </div>
    </section>
  )
}
