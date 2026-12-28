'use client'

import Link from 'next/link'
import { Fragment, useEffect, useId, useState, useTransition, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { changeKeepAction, changePictureAction, cutAgain, generateAngleAction, generateGap, quoteAngleAction, quoteGap, type PlanResult } from '@/app/[lang]/gallery/plan/actions'
import type { Bildplan, PlanKeep, PlanRow, PlanSource } from '@/lib/orders/bildplan'
import type { PictureForm } from '@/lib/orders/shared'
import { plainWord, ZOOMS } from '@/lib/orders/pictures'
import { SpotButton, SpotMark, SpotPanel, useSpots } from './SpotPanel'
import { areaState, checkState, sortedFindings, type CheckFinding, type SelfCheck } from '@/lib/orders/check-shared'

type T = Record<string, string>
type Run = (fn: () => Promise<PlanResult>) => void
const COLOR: Record<PlanSource | 'speaker', string> = { med: 'brass', same: 'teal', free: 'slate', graf: 'lime', gap: 'coral', gen: 'coral', speaker: 'muted' }
const BEAT_COLORS = ['teal', 'coral', 'brass', 'slate']
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const fill = (s: string, map: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(map[k] ?? ''))
const tint = (c: string) => ({ '--c': `var(--${c})`, '--cb': `var(--${c}bg)` }) as CSSProperties

const seekTo = (s: number) => { const v = document.getElementById('bp-video') as HTMLVideoElement | null; if (!v) return; v.currentTime = Math.max(0, s - 0.3); v.scrollIntoView({ block: 'nearest' }); void v.play().catch(() => {}) }
const CHECK_ICON = { ok: 'M5 12.5l4.5 4.5L19 7.5', note: 'M12 7v6M12 16.6v.4', serious: 'M12 7v6M12 16.6v.4' } as const

/** What the director found when he checked his own finished video: the verdict, every area he checked, and each finding with its second. */
export function SelfCheckPanel({ check, t, lang, onNote }: { check: SelfCheck; t: T; lang: string; /** Turns a finding into a note at its second. */ onNote?: (at: number, text: string) => void }) {
  const state = checkState(check), list = sortedFindings(check), hid = useId()
  const verdict = state === 'ok' ? t.checkOk : state === 'serious' ? t.checkSerious : list.length === 1 ? t.checkNote1 : fill(t.checkNotes, { n: list.length })
  const say = (f: CheckFinding) => (f.kind === 'seen' ? f.text ?? '' : fill(t[`cf_${f.kind}`], { n: f.n === undefined ? '' : new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(f.n) }))
  return (
    <section className={`sc ${state}`} aria-labelledby={hid}>
      <header className="sc-top">
        <span className="sc-seal" aria-hidden="true"><svg viewBox="0 0 24 24"><path d={CHECK_ICON[state]} /></svg></span>
        <div><h2 id={hid}>{t.checkTitle}</h2><p className="sc-verdict">{verdict}</p></div>
      </header>
      <p className="sc-lead">{check.looked ? fill(t.checkLead, { n: check.looked }) : t.checkLeadMeasured}</p>
      <ul className="sc-areas">
        {check.areas.map((a) => { const st = areaState(check, a); return <li key={a} className={st}><b>{t[`ca_${a}`]}</b><span>{t[`cs_${st}`]}</span></li> })}
      </ul>
      {list.length === 0 ? <p className="sc-clean">{t.checkClean}</p> : (
        <ol className="sc-list">
          {list.map((f, i) => (
            <li key={i} className={f.level}>
              {f.at === null ? <span className="sc-at whole">{t.checkWhole}</span> : <button type="button" className="sc-at" aria-label={fill(t.checkJump, { t: clock(f.at) })} onClick={() => seekTo(f.at!)}>{clock(f.at)}</button>}
              <p>{say(f)}</p>
              {onNote && f.at !== null ? <button type="button" className="sc-note" onClick={() => onNote(f.at!, say(f))}>{t.spFromCheck}</button> : <span className="sc-how">{f.kind === 'seen' ? t.checkSeenBy : t.checkMeasured}</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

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

type Price = { seconds: number; usd: number }

/**
 * What the video shows of a moment, as style for a picture: the frame of this version around the person, closer when it moves in. The
 * page draws it with the same rule as the render, so the monitor shows the cut before it is cut.
 */
function viewOf(k: PlanKeep, screen: number, z?: number): CSSProperties {
  return { '--img': k.frame ? `url("${k.frame}")` : 'none', '--x': String(k.x ?? 0.5), '--z': String(z ?? (k.room ? 1 : k.z)), '--fit': String(Math.min(1, screen / Math.max(0.2, k.ar))) } as CSSProperties
}
/** The whole picture over a blurred copy: the room, or a clip narrower than the version. */
const wholeOf = (k: PlanKeep, screen: number) => k.room || k.ar < screen - 0.1

/** Several cameras for 1 sentence: what it does, its price before the click, while it is made, and the result with its switch. */
function MultiCam({ k, plan, t, run, lock, lang, beat }: { k: PlanKeep; plan: Bildplan; t: T; run: Run; lock: boolean; lang: string; beat: string | null }) {
  const [quote, setQuote] = useState<{ short: Price; full: Price | null; whole: boolean } | null>(null)
  const [len, setLen] = useState<'short' | 'full'>('short')
  const [err, setErr] = useState<string | null>(null)
  const errorText = (code: string) => ({ angle_not_set_up: t.angleNotSet, angle_balance: t.angleBalance, sentence_not_in_video: t.angleNotInVideo, price_changed: t.anglePrice, angle_running: t.angleRunning } as Record<string, string>)[code] ?? t.failed
  const offer = plan.angleReady && !k.angle && !k.making
  useEffect(() => {
    if (!offer) return
    let live = true
    quoteAngleAction(plan.variantId, k.i).then((q) => { if (!live) return; if (q.ok) setQuote({ short: q.short, full: q.full, whole: q.whole }); else setErr(errorText(q.code)) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k.i, offer, plan.variantId])
  const views = [t.mcSide, t.mcLow, t.mcHigh, t.mcFront]
  if (k.making) return <section className="wb-multi making" aria-label={t.mc}><p className="wb-state"><i aria-hidden="true" />{t.angleMaking}</p><h3>{t.mc}</h3><p>{t.mcWhat}</p></section>
  if (k.angle) {
    const ms = Math.round(k.angle.lag * 1000)
    return (
      <section className="wb-multi done" aria-label={t.mc}>
        <div className="wb-mbody">
          <p className="wb-state"><i aria-hidden="true" />{k.angle.usd !== null ? fill(t.mcDoneCost, { usd: money(k.angle.usd, lang) }) : t.mcDone}</p>
          <h3>{t.mc}</h3>
          {k.angle.frames.length > 0 && <ol className="wb-board">{k.angle.frames.map((f, j) => <li key={j}><img src={f} alt="" /></li>)}</ol>}
          <div className="wb-toggle" role="group" aria-label={t.mc}>
            <button type="button" aria-pressed={!k.angle.on} className={!k.angle.on ? 'on' : ''} disabled={lock || !k.angle.on} onClick={() => run(() => changeKeepAction(plan.variantId, k.i, { kind: 'angle', on: false }))}>{t.mcOrig}</button>
            <button type="button" aria-pressed={k.angle.on} className={k.angle.on ? 'on gold' : ''} disabled={lock || k.angle.on} onClick={() => run(() => changeKeepAction(plan.variantId, k.i, { kind: 'angle', on: true }))}>{t.mc}</button>
          </div>
          {k.angle.on && (
            <>
              <p className="wb-fine">{fill(t.lips, { ms })}</p>
              <div className="wb-mini-btns" role="group" aria-label={fill(t.lips, { ms })}>
                <button type="button" disabled={lock} onClick={() => run(() => changeKeepAction(plan.variantId, k.i, { kind: 'lips', dir: 'early' }))}>{t.lipsEarly}</button>
                <button type="button" disabled={lock} onClick={() => run(() => changeKeepAction(plan.variantId, k.i, { kind: 'lips', dir: 'late' }))}>{t.lipsLate}</button>
              </div>
            </>
          )}
        </div>
      </section>
    )
  }
  const price = len === 'full' && quote?.full ? quote.full : quote?.short
  return (
    <section className={`wb-multi${k.tip ? ' tip' : ''}`} aria-label={t.mc}>
      {k.tip && <p className="wb-ribbon">{beat ? fill(t.mcTip, { b: beat }) : t.mcTipPlain}</p>}
      <div className="wb-mbody">
        <h3>{t.mc}</h3>
        <p>{t.mcWhat}</p>
        <ol className="wb-views" aria-label={t.mcViews}>{views.map((v, j) => <li key={j}><i className={`wb-cam c${j}`} aria-hidden="true" />{v}</li>)}</ol>
        <p className="wb-fine">{t.mcPlace}</p>
        {k.failed && <p className="wb-note bad">{k.failed === 'angle_balance' ? t.angleBalance : t.angleFailed}</p>}
        {!plan.angleReady ? (
          <p className="wb-cta"><button type="button" className="wb-gold" disabled>{t.mc}</button><span className="wb-fine">{t.angleOff}</span></p>
        ) : quote ? (
          <>
            <div className="wb-lens" role="radiogroup" aria-label={t.mc}>
              <button type="button" role="radio" aria-checked={len === 'short'} className={len === 'short' ? 'on' : ''} onClick={() => setLen('short')}><b>{quote.whole ? fill(t.mcFull, { s: quote.short.seconds }) : t.mcShort}</b><span>{money(quote.short.usd, lang)}</span></button>
              {quote.full && <button type="button" role="radio" aria-checked={len === 'full'} className={len === 'full' ? 'on' : ''} onClick={() => setLen('full')}><b>{fill(t.mcFull, { s: quote.full.seconds })}</b><span>{money(quote.full.usd, lang)}</span></button>}
            </div>
            <p className="wb-cta"><button type="button" className="wb-gold" disabled={lock} onClick={() => run(async () => { const r = await generateAngleAction(plan.variantId, k.i, quote.full && len === 'full' ? 'full' : 'short', price!.usd); if (!r.ok) setErr(errorText(r.code)); return r })}>{fill(t.mcGo, { usd: money(price!.usd, lang) })}</button></p>
            <p className="wb-fine">{t.mcFine}</p>
          </>
        ) : !err ? <p className="wb-fine" role="status">{t.quoting}</p> : null}
        {err && <p className="wb-note bad" role="alert">{err}</p>}
      </div>
    </section>
  )
}

/**
 * Who is in the picture, as 1 monitor: it shows exactly what the video shows of the sentence that is picked below in the film strip.
 * Everything is already decided by the director; a change by hand is 1 tap, and the plan marks what the director had chosen.
 */
function WhoPanel({ plan, t, run, busy, lang }: { plan: Bildplan; t: T; run: Run; busy: boolean; lang: string }) {
  const keeps = plan.keeps.filter((k) => k.inCut).sort((a, b) => a.at - b.at)
  // Several cameras only show once they can be made, or where some were already made or are being made: an offer nobody can use confuses.
  const cam = plan.angleReady || keeps.some((x) => x.angle || x.making)
  const tipOf = (x: PlanKeep) => cam && x.tip
  const [sel, setSel] = useState(() => keeps.find((k) => k.angle || tipOf(k))?.i ?? keeps[0]?.i ?? 0)
  const [cutOnly, setCutOnly] = useState<number | null>(null)
  if (!keeps.length) return null
  const pos = Math.max(0, keeps.findIndex((k) => k.i === sel))
  const k = keeps[pos]
  const framed = plan.people.length > 0 && keeps.some((x) => x.wide)
  const who = names(plan.people.length, t)
  const total = plan.track.at(-1)?.to ?? plan.duration
  const end = keeps[pos + 1]?.at ?? total
  const beatAt = (at: number) => [...plan.beats].reverse().find((b) => at >= b.from - 0.05) ?? null
  const beat = beatAt(k.at)
  const lock = busy || !plan.editable || k.making
  const change = (c: Parameters<typeof changeKeepAction>[2]) => run(() => changeKeepAction(plan.variantId, k.i, c))
  // The monitor shows the word as the finished film shows it; a change of the framing shows the new framing instead.
  const frame = (c: Parameters<typeof changeKeepAction>[2]) => { setCutOnly(k.i); change(c) }
  const shot = k.word?.frame && cutOnly !== k.i ? k.word.frame : null
  const same = (a: string | null, b: string | null) => !!a && !!b && plainWord(a) === plainWord(b)
  const words = keeps.filter((x) => x.word?.state === 'ok').length
  // The block of this sentence as it is now, its main word marked, so a word taken in or out never moves the main word by itself.
  const lines = (k.word?.lines ?? []).map((l) => ({ w: l.w, main: l.role === 'hero' }))
  const setLines = (next: { w: string; main?: boolean }[]) => change({ kind: 'words', lines: next })
  const roleOf = (r: string | null) => (r === 'hero' ? t.roleHero : r === 'num' ? t.roleNum : r === 'ghost' ? t.roleGhost : r === 'lead' ? t.roleLead : t.roleOut)
  const whole = wholeOf(k, plan.screen)
  const playing = !!(k.angle?.on && k.angle.video)
  const personOf = (x: PlanKeep) => (x.room ? 'room' : x.person)
  const switches = keeps.filter((x, j) => j > 0 && framed && personOf(x) !== personOf(keeps[j - 1])).length
  const closer = keeps.filter((x) => !x.room && x.z > 1).length
  const unsure = keeps.filter((x) => x.unsure).length
  const tips = keeps.filter(tipOf).length, cams = keeps.filter((x) => x.angle).length
  const chipWho = playing ? t.mc : k.room ? t.room : framed && k.person !== null ? who[k.person]?.long : [t.zWide, t.zMedium, t.zClose][ZOOMS.indexOf(k.z)]
  const zName = [t.zWide, t.zMedium, t.zClose]
  const pc = (n: number | null | 'room') => (n === 'room' || n === null ? ({ '--pc': 'var(--ink)', '--pcbg': 'var(--surface2)' } as CSSProperties) : ({ '--pc': `var(--${PERSON[n % 4]})`, '--pcbg': `var(--${PERSON[n % 4]}bg)` } as CSSProperties))
  const go = (j: number) => { const n = keeps[Math.max(0, Math.min(keeps.length - 1, j))]; if (n) setSel(n.i) }
  const D = <em className="wb-dmark">Director</em>
  return (
    <section className="wb" id="ausschnitt" aria-labelledby="wb-h">
      <header className="wb-head">
        <h2 id="wb-h">{t.whoTitle}</h2>
        <p className="wb-ready"><i aria-hidden="true" />{t.whoReady}</p>
        <p>{cam ? (framed ? t.whoIntroFramed : t.whoIntroOne) : framed ? t.whoIntroFramedPlain : t.whoIntroOnePlain}</p>
        <ul className="wb-chips">
          {framed && <li>{one(plan.people.length, t.whoPeopleOne, t.whoPeople)}</li>}
          {switches > 0 && <li>{one(switches, t.whoSwitchesOne, t.whoSwitches)}</li>}
          {closer > 0 && <li>{one(closer, t.whoCloserOne, t.whoCloser)}</li>}
          {unsure > 0 && <li className="warn">{one(unsure, t.whoUnsureOne, t.whoUnsure)}</li>}
          {cam && (tips > 0 || cams > 0) && <li className="gold">{fill(t.mcChip, { d: cams, r: tips })}</li>}
          {plan.words && plan.blocks > 0 && <li className="word">{one(plan.blocks, t.wordsChipOne, t.wordsChip)}</li>}
        </ul>
      </header>
      <div className="wb-stage">
        <div key={k.i} className="wb-view" style={{ ...viewOf(k, plan.screen), ...pc(framed ? personOf(k) : 0) }}>
          <i className="wb-backdrop" aria-hidden="true" />
          <div className="wb-moncol">
            <div className={`wb-monitor${whole ? ' whole' : ''}`} style={{ aspectRatio: String(plan.screen) }}>
              <i className="wb-blur" aria-hidden="true" /><i className="wb-pic" aria-hidden="true" />
              {playing && <video key={k.angle!.video!} src={k.angle!.video!} autoPlay muted loop playsInline aria-hidden="true" />}
              {shot && !playing && <img className="wb-wshot" src={shot} alt={`${t.wordTitle}: ${k.word!.lines.map((l) => l.w).join(' ')}`} />}
              <i className="wb-glass" aria-hidden="true" />
              <span className="wb-tc">{clock(Math.max(0, k.at))}</span>
              {shot && !playing ? <span className="wb-chip word">{t.wordFilm}</span> : chipWho && <span className={`wb-chip${playing ? ' gold' : ''}`}>{chipWho}</span>}
              {k.text && !(shot && !playing) && <p className="wb-sub">{k.text}</p>}
            </div>
            {k.word?.frame && !playing && (
              <div className="wb-toggle wb-wtoggle" role="group" aria-label={t.wordTitle}>
                <button type="button" aria-pressed={!!shot} className={shot ? 'on word' : ''} onClick={() => setCutOnly(null)}>{t.wordWith}</button>
                <button type="button" aria-pressed={!shot} className={!shot ? 'on' : ''} onClick={() => setCutOnly(k.i)}>{t.wordCut}</button>
              </div>
            )}
            {pos > 0 && <button type="button" className="wb-nav prev" aria-label={t.prevSentence} onClick={() => go(pos - 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>}
            {pos < keeps.length - 1 && <button type="button" className="wb-nav next" aria-label={t.nextSentence} onClick={() => go(pos + 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>}
            <p className="wb-moncap">{t.monCap}</p>
          </div>
          <div className="wb-side">
            <p className="wb-meta"><span>{fill(t.sentenceOf, { i: pos + 1, n: keeps.length })}</span><span>{fill(t.spanTo, { a: clock(Math.max(0, k.at)), b: clock(end) })}</span>{beat && <span className="beat" style={tint(BEAT_COLORS[Math.max(0, plan.beats.indexOf(beat)) % BEAT_COLORS.length])}>{beat.name}</span>}</p>
            <blockquote>{k.text ? `„${k.text}“` : ''}</blockquote>
            {k.unsure && <p className="wb-note warn">{t.unsure}</p>}
            <div className={`wb-controls${framed && k.wide ? '' : ' split'}`}>
              <figure className="wb-source" style={{ aspectRatio: String(Math.min(2.4, Math.max(0.45, k.ar))) }}><i className="wb-win" aria-hidden="true" /><figcaption>{t.srcCap}</figcaption></figure>
              {framed && k.wide && (
                <fieldset className="wb-pick"><legend>{t.whoLabel}</legend>
                  <div className="wb-persons">
                    {plan.people.map((p, n) => {
                      const on = !k.room && k.person === n
                      return <button key={n} type="button" className={`wb-opt${on ? ' on' : ''}`} style={pc(n)} aria-pressed={on} disabled={lock || on} onClick={() => frame({ kind: 'person', x: p.x })}><Face src={p.frame} x={p.x} cls="wb-face" /><b>{who[n].long}</b>{!k.director.room && k.director.person === n && D}</button>
                    })}
                    <button type="button" className={`wb-opt room${k.room ? ' on' : ''}`} style={pc('room')} aria-pressed={k.room} disabled={lock || k.room} onClick={() => frame({ kind: 'room' })}><i className="wb-face roomface" aria-hidden="true" /><b>{t.room}</b>{k.director.room && D}</button>
                  </div>
                </fieldset>
              )}
              <fieldset className="wb-pick"><legend>{t.zoomLabel}</legend>
                <div className="wb-zooms">
                  {ZOOMS.map((z, n) => {
                    const on = !k.room && k.z === z
                    return <button key={z} type="button" className={`wb-zopt${on ? ' on' : ''}`} aria-pressed={on} disabled={lock || on || k.room || playing} onClick={() => frame({ kind: 'zoom', z })}><i className="wb-mini" style={{ aspectRatio: String(plan.screen), ...viewOf(k, plan.screen, z) }}><i className="wb-pic" /></i><b>{zName[n]}</b>{!k.director.room && k.director.z === z && D}</button>
                  })}
                </div>
                {k.room && <p className="wb-note">{t.roomNoZoom}</p>}
                {playing && <p className="wb-note">{t.mcZoomNote}</p>}
                {!k.room && !playing && k.soft && <p className="wb-note warn">{t.soft}</p>}
              </fieldset>
            </div>
            {k.word && (
              <fieldset className={`wb-pick wb-words wb-block${k.word.tone ? ' t1' : ''}`}><legend>{t.wordTitle}</legend>
                <p className="wb-whint">{t.wordHint}</p>
                {k.word.lines.length > 0 && (
                  <ol className="wb-lines">
                    {k.word.lines.map((l, n) => {
                      const main = l.role === 'hero'
                      return (
                        <li key={`${n}-${l.w}`} className={`wb-line ${l.role ?? 'out'}`}>
                          <span className="wb-lw">{l.w}</span>
                          <span className="wb-role">{roleOf(l.role)}</span>
                          {same(l.w, k.word!.director) && D}
                          <button type="button" className={`wb-mainbtn${main ? ' on' : ''}`} aria-pressed={main} disabled={lock || main || k.word!.blocked} onClick={() => setLines(lines.map((x, j) => ({ w: x.w, main: j === n })))}>
                            {main ? t.wordMain : <><span className="wb-mlong">{t.wordAsMain}</span><span className="wb-mshort">{t.wordMain}</span></>}
                          </button>
                          <button type="button" className="wb-x" aria-label={fill(t.wordRemove, { w: l.w })} disabled={lock} onClick={() => setLines(lines.filter((_, j) => j !== n))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
                        </li>
                      )
                    })}
                  </ol>
                )}
                {!k.word.blocked && k.word.options.length > 0 && <p className="wb-addcap">{t.wordAdd}</p>}
                <div className="wb-wchips">
                  {!k.word.blocked && k.word.options.map((o) => <button key={o} type="button" className="wb-wopt" disabled={lock} onClick={() => setLines([...lines, { w: o }])}>{o}</button>)}
                  <button type="button" className={`wb-wopt none${!k.word.lines.length ? ' on' : ''}`} aria-pressed={!k.word.lines.length} disabled={lock || !k.word.lines.length} onClick={() => setLines([])}>{t.wordNone}{k.word.director === null && D}</button>
                </div>
                {k.word.blocked ? <p className="wb-note">{t.wordPicture}</p>
                  : k.word.state === 'close' ? <p className="wb-note warn">{t.wordClose}</p>
                  : k.word.state === 'title' ? <p className="wb-note warn">{t.wordTitleBoard}</p>
                  : k.word.state === 'missing' ? <p className="wb-note warn">{t.wordMissing}</p>
                  : k.word.state === 'dropped' ? <p className="wb-note warn">{k.word.why === 'room' ? t.wordDroppedRoom : k.word.why === 'person' ? t.wordDroppedPerson : t.wordDropped}</p>
                  : k.word.lines.length >= 5 ? <p className="wb-note">{t.wordFull}</p>
                  : k.word.state === 'ok' && !k.word.frame ? <p className="wb-note word">{t.wordNew}</p> : null}
              </fieldset>
            )}
            {cam && <MultiCam key={k.i} k={k} plan={plan} t={t} run={run} lock={lock} lang={lang} beat={beat?.name ?? null} />}
          </div>
        </div>
      </div>
      <div className="wb-strip">
        <div className="wb-stripcap">
          <p><span className="long">{t.stripCap}</span><span className="short">{t.stripCapShort}</span></p>
          <ul className="wb-legend">
            {keeps.some((x) => tipOf(x) && !x.angle) && <li><i className="wb-flag cam" />{t.legendTip}</li>}
            {keeps.some((x) => x.angle) && <li><i className="wb-flag cam full" />{t.legendCam}</li>}
            {keeps.some((x) => x.unsure) && <li><i className="wb-flag unsure" />{t.legendUnsure}</li>}
            {words > 0 && <li><i className="wb-flag word" />{t.legendWord}</li>}
          </ul>
        </div>
        <ol>
          {keeps.map((x, j) => {
            const b = plan.beats.find((bb) => x.at >= bb.from - 0.05 && (j === 0 || keeps[j - 1].at < bb.from - 0.05))
            const cut = j > 0 && framed && personOf(x) !== personOf(keeps[j - 1])
            const playingX = !!(x.angle?.on && x.angle.frames.length)
            return (
              <Fragment key={x.i}>
                {b && <li className="wb-beatmark" style={tint(BEAT_COLORS[Math.max(0, plan.beats.indexOf(b)) % BEAT_COLORS.length])} aria-hidden="true"><span>{b.name}</span></li>}
                {cut && <li className="wb-cutmark" aria-hidden="true"><span>{t.switchShort}</span></li>}
                <li>
                  <button type="button" className={`wb-t${x.i === sel ? ' on' : ''}`} aria-pressed={x.i === sel} aria-label={`${fill(t.sentenceOf, { i: j + 1, n: keeps.length })}, ${clock(Math.max(0, x.at))}`} onClick={() => setSel(x.i)} style={{ ...viewOf(x, plan.screen), ...pc(framed ? personOf(x) : 0) }}>
                    <span className={`wb-tile${wholeOf(x, plan.screen) ? ' whole' : ''}`} style={{ aspectRatio: String(plan.screen) }}>
                      <i className="wb-pic" />
                      {playingX && <img className="wb-tcam" src={x.angle!.frames[1] ?? x.angle!.frames[0]} alt="" />}
                      {(tipOf(x) || x.angle) && <i className={`wb-flag cam${x.angle ? ' full' : ''}`} />}
                      {x.unsure && <i className="wb-flag unsure" />}
                      {x.making && <i className="wb-flag making" />}
                      {x.word?.state === 'ok' && <i className="wb-flag word" />}
                    </span>
                    <span className="wb-tt">{clock(Math.max(0, x.at))}</span>
                  </button>
                </li>
              </Fragment>
            )
          })}
        </ol>
      </div>
      <ol className="wb-guide"><li><b>{t.guide1t}</b>{t.guide1}</li><li><b>{t.guide2t}</b>{t.guide2}</li><li><b>{cam ? t.guide3t : t.guide3tPlain}</b>{cam ? t.guide3 : t.guide3Plain}</li></ol>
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
  const pins = (plan.check?.findings ?? []).filter((f) => f.at !== null)
  const free = plan.rows.some((r) => r.source === 'free')
  const beats = plan.beats.length ? plan.beats : [{ name: '', from: 0, to: total }]
  const pct = (s: number) => `${((s / Math.max(total, 0.1)) * 100).toFixed(2)}%`
  const laned = plan.people.length > 0 && plan.lane.some((l) => l.who !== 'one')
  const who = names(plan.people.length, t)
  const spots = useSpots(plan, t, lang)
  // Notes need a video and its stored cut: only there can the director change exactly 1 place.
  const noted = !!plan.video && !!plan.spots.stamp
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

        <div className={`bp-hero${plan.screen > 1 ? ' wide' : ''}`}>
          <div className={`bp-left${spots.draft ? ' marking' : ''}`}>
            <div className="bp-phone" style={{ '--ar': String(plan.screen) } as CSSProperties}>
              {plan.video ? <video id="bp-video" src={plan.video} poster={plan.thumb ?? undefined} controls={!spots.draft} playsInline preload="metadata" /> : plan.thumb ? <img src={plan.thumb} alt={t.preview} /> : null}
              {noted && <SpotMark spots={spots} t={t} />}
            </div>
            {noted && <SpotButton spots={spots} plan={plan} t={t} />}
          </div>
          <div className="bp-head">
            <h1>{t.title}</h1>
            <p className="bp-sub">„{plan.title}“</p>
            {noted && <SpotPanel spots={spots} plan={plan} t={t} />}
            {plan.about && (
              <div className="bp-about">
                <span className="lab">{t.about}</span>
                <p>{plan.about}</p>
                <p className="read">{fill(t.read, { m: clock(plan.read), b: plan.beats.length, n: plan.rows.length })}</p>
              </div>
            )}
            {plan.check && <SelfCheckPanel check={plan.check} t={t} lang={lang} onNote={noted && plan.editable && !spots.draft && !spots.full ? spots.begin : undefined} />}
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
                {pins.length > 0 && <div className="bp-pins">{pins.map((f, i) => <span key={i} className={`bp-pin ${f.level}`} style={{ left: pct(f.at!) }} title={fill(t.checkPin, { t: clock(f.at!) })} />)}</div>}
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
