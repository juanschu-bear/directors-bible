'use client'

import Link from 'next/link'
import { useState, useTransition, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { changeKeepAction, changePictureAction, cutAgain, generateAngleAction, generateGap, quoteAngleAction, quoteGap, type PlanResult } from '@/app/[lang]/gallery/plan/actions'
import type { Bildplan, PlanKeep, PlanRow, PlanSource } from '@/lib/orders/bildplan'
import type { PictureForm } from '@/lib/orders/shared'
import { ZOOMS } from '@/lib/orders/pictures'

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

const PERSON = ['p1', 'p2', 'p3', 'p4']
const ptint = (n: number | null) => (n === null ? ({ '--pc': 'var(--muted)', '--pb': 'var(--surface2)' } as CSSProperties) : ({ '--pc': `var(--${PERSON[n % 4]})`, '--pb': `var(--${PERSON[n % 4]}bg)` } as CSSProperties))
const one = (n: number, a: string, b: string) => fill(n === 1 ? a : b, { n })
const money = (usd: number, lang: string) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD' }).format(usd)

/** Short and long names of the people, by where they stand: left and right, with a middle for 3, numbers beyond. */
function names(n: number, t: T) {
  if (n <= 1) return [{ short: t.pOne, long: t.pOne }]
  if (n === 2) return [{ short: t.pLeft, long: t.personLeft }, { short: t.pRight, long: t.personRight }]
  if (n === 3) return [{ short: t.pLeft, long: t.personLeft }, { short: t.pMid, long: t.personMid }, { short: t.pRight, long: t.personRight }]
  return Array.from({ length: n }, (_, i) => ({ short: String(i + 1), long: fill(t.pN, { n: i + 1 }) }))
}

/** A face out of the picture of a moment: the picture, moved and enlarged onto where the person stands. */
function Face({ src, x, cls }: { src: string | null; x: number; cls: string }) {
  return <span className={cls} aria-hidden="true" style={src ? { backgroundImage: `url(${src})`, backgroundPosition: `${(x * 100).toFixed(0)}% 28%` } : undefined} />
}

/** The window the video shows of the moment: as wide as the narrowest version allows, smaller when it moves in, around the person. */
function windowOf(k: PlanKeep, narrow: number) {
  if (k.room) return { left: 0, top: 0, width: 100, height: 100 }
  const z = k.angle?.on ? 1 : k.z
  const w = Math.min(1, narrow / k.ar) / z, h = 1 / z, x = k.x ?? 0.5
  const left = Math.max(0, Math.min(1 - w, x - w / 2)), top = (1 - h) * 0.38
  return { left: left * 100, top: top * 100, width: w * 100, height: h * 100 }
}

function AngleBox({ k, plan, t, run, lock, lang }: { k: PlanKeep; plan: Bildplan; t: T; run: Run; lock: boolean; lang: string }) {
  const [quote, setQuote] = useState<{ seconds: number; usd: number } | null>(null)
  const [asking, setAsking] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const errorText = (code: string) => ({ angle_not_set_up: t.angleNotSet, angle_balance: t.angleBalance, sentence_not_in_video: t.angleNotInVideo, price_changed: t.anglePrice, angle_running: t.angleRunning } as Record<string, string>)[code] ?? t.failed
  if (k.making) return <p className="bp-angle making" role="status"><i aria-hidden="true" />{t.angleMaking}</p>
  if (k.angle) {
    const ms = Math.round(k.angle.lag * 1000)
    return (
      <div className={`bp-angle done${k.angle.on ? '' : ' off'}`}>
        <p><b>{t.angleDone}</b> {k.angle.usd !== null ? fill(t.angleCost, { usd: money(k.angle.usd, lang) }) : ''}</p>
        {k.angle.on && (
          <>
            <p className="lips">{fill(t.lips, { ms })}</p>
            <div className="bp-mini" role="group" aria-label={fill(t.lips, { ms })}>
              <button type="button" disabled={lock} onClick={() => run(() => changeKeepAction(plan.variantId, k.i, { kind: 'lips', dir: 'early' }))}>{t.lipsEarly}</button>
              <button type="button" disabled={lock} onClick={() => run(() => changeKeepAction(plan.variantId, k.i, { kind: 'lips', dir: 'late' }))}>{t.lipsLate}</button>
            </div>
          </>
        )}
        <button type="button" className="bp-link" disabled={lock} onClick={() => run(() => changeKeepAction(plan.variantId, k.i, { kind: 'angle', on: !k.angle!.on }))}>{k.angle.on ? t.angleBack : t.angleAgain}</button>
      </div>
    )
  }
  const ask = async () => {
    setAsking(true); setErr(null)
    const q = await quoteAngleAction(plan.variantId, k.i)
    setAsking(false)
    if (q.ok) setQuote({ seconds: q.seconds, usd: q.usd })
    else setErr(errorText(q.code))
  }
  if (!plan.angleReady) return <p className="bp-angle"><button type="button" className="btn ghost xs" disabled>{t.angle}</button><span>{t.angleOff}</span></p>
  return (
    <div className="bp-angle">
      {k.failed && <p className="bp-cost bad">{k.failed === 'angle_balance' ? t.angleBalance : t.angleFailed}</p>}
      {!quote ? (
        <p><button type="button" className="btn ghost xs" disabled={lock || asking} aria-busy={asking} onClick={ask}>{asking ? t.quoting : t.angle}</button><span>{t.angleHint}</span></p>
      ) : (
        <>
          <p className="bp-cost">{fill(t.angleSeconds, { s: quote.seconds })}</p>
          <div className="bp-btns">
            <button type="button" className="btn primary xs" disabled={lock} onClick={() => run(async () => { const r = await generateAngleAction(plan.variantId, k.i, quote.usd); if (r.ok) setQuote(null); else setErr(errorText(r.code)); return r })}>{fill(t.angleConfirm, { usd: money(quote.usd, lang) })}</button>
            <button type="button" className="btn ghost xs" onClick={() => setQuote(null)}>{t.cancel}</button>
          </div>
        </>
      )}
      {err && <p className="bp-cost bad" role="alert">{err}</p>}
    </div>
  )
}

function Shot({ k, plan, t, run, busy, lang }: { k: PlanKeep; plan: Bildplan; t: T; run: Run; busy: boolean; lang: string }) {
  const lock = busy || !plan.editable || k.making
  const who = names(plan.people.length, t)
  const win = windowOf(k, plan.narrow)
  const pos = (a: number, size: number) => (size >= 100 ? 50 : (a / (100 - size)) * 100)
  const zName = [t.zWide, t.zMedium, t.zClose]
  const change = (c: Parameters<typeof changeKeepAction>[2]) => run(() => changeKeepAction(plan.variantId, k.i, c))
  return (
    <figure className={`bp-shot${k.unsure ? ' unsure' : ''}`} style={ptint(k.room ? null : k.person)}>
      <div className="bp-frame" style={{ aspectRatio: `${Math.min(2.4, Math.max(0.5, k.ar))}`, ...(k.frame ? { '--img': `url(${k.frame})` } : {}) } as CSSProperties}>
        {k.frame && <span className={`bp-win${k.room ? ' room' : ''}`} style={{ left: `${win.left}%`, top: `${win.top}%`, width: `${win.width}%`, height: `${win.height}%`, backgroundSize: `${(10000 / win.width).toFixed(1)}% ${(10000 / win.height).toFixed(1)}%`, backgroundPosition: `${pos(win.left, win.width).toFixed(1)}% ${pos(win.top, win.height).toFixed(1)}%` }} />}
        {k.angle?.on && k.angle.thumb && <span className="bp-angle-in"><img src={k.angle.thumb} alt="" /><em>{t.angleBadge}</em></span>}
      </div>
      <figcaption>
        <b className="bp-at">{clock(Math.max(0, k.at))}</b>
        {k.text && <q>{k.text.length > 90 ? `${k.text.slice(0, 88).replace(/\s+\S*$/, '')} …` : k.text}</q>}
        {k.unsure && <p className="bp-unsure">{t.unsure}</p>}
        {k.wide && plan.people.length > 0 && (
          <div className="bp-pseg" role="group" aria-label={t.whoLabel} style={{ gridTemplateColumns: `repeat(${plan.people.length}, 1fr) 1.5fr` }}>
            {plan.people.map((p, n) => {
              const on = !k.room && k.person === n
              return <button key={n} type="button" className={on ? 'on' : ''} style={ptint(n)} aria-pressed={on} disabled={lock || on} onClick={() => change({ kind: 'person', x: p.x })}>{who[n].short}</button>
            })}
            <button type="button" className={k.room ? 'on room' : ''} aria-pressed={k.room} disabled={lock || k.room} onClick={() => change({ kind: 'room' })}>{t.room}</button>
          </div>
        )}
        <div className="bp-zseg" role="group" aria-label={t.zoomLabel}>
          {ZOOMS.map((z, n) => {
            const on = !k.room && k.z === z
            return <button key={z} type="button" className={on ? 'on' : ''} aria-pressed={on} disabled={lock || on || !!k.angle?.on} onClick={() => change({ kind: 'zoom', z })}>{zName[n]}</button>
          })}
        </div>
        {k.soft && <p className="bp-soft">{t.soft}</p>}
        <AngleBox k={k} plan={plan} t={t} run={run} lock={lock} lang={lang} />
      </figcaption>
    </figure>
  )
}

/** Who is in the picture, sentence by sentence: the people of the video, then the sentences in runs of 1 person with the hard cut between. */
function WhoPanel({ plan, t, run, busy, lang }: { plan: Bildplan; t: T; run: Run; busy: boolean; lang: string }) {
  const keeps = plan.keeps.filter((k) => k.inCut).sort((a, b) => a.at - b.at)
  if (!keeps.length) return null
  const framed = keeps.some((k) => k.wide) && plan.people.length > 0
  const who = names(plan.people.length, t)
  const runs: { person: number | 'room' | null; keeps: PlanKeep[] }[] = []
  for (const k of keeps) {
    const p = !framed ? null : k.room ? 'room' : k.person
    const last = runs.at(-1)
    if (last && last.person === p) last.keeps.push(k)
    else runs.push({ person: p, keeps: [k] })
  }
  const total = plan.track.at(-1)?.to ?? plan.duration
  const switches = runs.length - 1
  const closer = keeps.filter((k) => !k.room && k.z > 1).length
  const unsure = keeps.filter((k) => k.unsure).length
  const rooms = keeps.filter((k) => k.room).length
  const label = (p: number | 'room' | null) => (p === 'room' ? t.room : p === null ? '' : who[p]?.long ?? '')
  return (
    <section className="bp-who" id="ausschnitt" aria-labelledby="bp-who-h">
      <header className="bp-who-head">
        <div>
          <h2 id="bp-who-h">{t.whoTitle}</h2>
          <p>{framed ? t.whoWide : t.whoOne}</p>
        </div>
        <div className="bp-stats">
          {framed && <span>{one(plan.people.length, t.whoPeopleOne, t.whoPeople)}</span>}
          {framed && switches > 0 && <span>{one(switches, t.whoSwitchesOne, t.whoSwitches)}</span>}
          {closer > 0 && <span>{one(closer, t.whoCloserOne, t.whoCloser)}</span>}
          {plan.angles.count > 0 && <span className="ang">{fill(plan.angles.count === 1 ? t.whoAnglesOne : t.whoAngles, { n: plan.angles.count, usd: money(plan.angles.usd, lang) })}</span>}
          {unsure > 0 && <span className="warn">{one(unsure, t.whoUnsureOne, t.whoUnsure)}</span>}
        </div>
      </header>
      {framed && (
        <div className="bp-cast">
          {plan.people.map((p, n) => (
            <div key={n} className="bp-person" style={ptint(n)}>
              <Face src={p.frame} x={p.x} cls="bp-face" />
              <div><b>{who[n].long}</b><span>{one(p.count, t.speaksInOne, t.speaksIn)}{p.count ? `, ${clock(p.from)} ${fill(t.until, { t: clock(p.to) })}` : ''}</span></div>
            </div>
          ))}
          <div className={`bp-person room${rooms ? ' used' : ''}`}>
            <span className="bp-roomicon" aria-hidden="true"><svg viewBox="0 0 40 24"><rect x="1" y="1" width="38" height="22" rx="4" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="13" cy="10" r="3.2" fill="currentColor" /><path d="M7 21c1-4 3.5-6 6-6s5 2 6 6" fill="currentColor" /><circle cx="27" cy="10" r="3.2" fill="currentColor" /><path d="M21 21c1-4 3.5-6 6-6s5 2 6 6" fill="currentColor" /></svg></span>
            <div><b>{t.room}</b><span>{rooms ? fill(t.roomSub, { n: rooms }) : t.roomNone}</span></div>
          </div>
        </div>
      )}
      {runs.map((r, j) => {
        const end = runs[j + 1]?.keeps[0].at ?? total
        const p = typeof r.person === 'number' ? plan.people[r.person] : null
        return (
          <div key={j} className="bp-run" style={ptint(typeof r.person === 'number' ? r.person : null)}>
            {j > 0 && framed && <div className="bp-switch"><i aria-hidden="true" /><span>{fill(t.switchAt, { t: clock(r.keeps[0].at), who: label(r.person) })}</span><i aria-hidden="true" /></div>}
            {framed && (
              <p className="bp-runhead">
                {p ? <Face src={p.frame} x={p.x} cls="bp-face sm" /> : null}
                <b>{label(r.person)}</b>
                <span>{r.keeps.length === 1 ? fill(t.runSpanOne, { from: clock(r.keeps[0].at) }) : fill(t.runSpan, { from: clock(r.keeps[0].at), to: clock(end), n: r.keeps.length })}</span>
              </p>
            )}
            <div className="bp-shots">{r.keeps.map((k) => <Shot key={k.i} k={k} plan={plan} t={t} run={run} busy={busy} lang={lang} />)}</div>
          </div>
        )
      })}
      <p className="bp-hint"><b>{t.whoHintLabel}</b> {t.whoHint}</p>
    </section>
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
  const laned = plan.people.length > 0 && plan.lane.some((l) => l.who !== 'one')
  const who = names(plan.people.length, t)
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
                {laned && <p className="bp-lane-lab">{t.picsLabel}</p>}
                <div className="bp-bar">{plan.track.map((s, i) => <span key={i} className={`bp-seg-t${s.source === 'speaker' ? ' spk' : s.source === 'gap' ? ' gapseg' : ''}`} style={{ left: pct(s.from), width: pct(s.to - s.from), ...tint(COLOR[s.source]) }} />)}</div>
                {laned && (
                  <>
                    <p className="bp-lane-lab">{t.laneLabel}</p>
                    <div className="bp-lane">
                      {plan.lane.map((l, i) => <span key={i} className={`bp-ln${l.who === 'room' ? ' room' : ''}`} style={{ left: pct(l.from), width: pct(l.to - l.from), ...ptint(typeof l.who === 'number' ? l.who : null) }}><b>{l.who === 'room' ? t.room : l.who === 'one' ? '' : who[l.who]?.long}</b></span>)}
                      {plan.lane.slice(1).map((l, i) => <span key={`c${i}`} className="bp-cutmark" style={{ left: pct(l.from) }}>{i === 0 && <em>{t.switchShort}</em>}</span>)}
                    </div>
                  </>
                )}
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
        <WhoPanel plan={plan} t={t} run={run} busy={busy} lang={lang} />
        {free && <p className="bp-creditnote">{t.creditNote}</p>}
      </div>
    </section>
  )
}
