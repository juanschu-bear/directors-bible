'use client'

import { useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { SubmitButton } from '@/components/SubmitButton'
import { develop } from '@/app/[lang]/inspiration/actions'
import { clock, money, type InspirationAnalysis } from '@/lib/inspiration-shared'

export type InspirationView = { id: string; title: string; status: 'analysing' | 'ready' | 'failed'; frames: number; createdAt: string; analysis: InspirationAnalysis | null; sheets: string[]; video: string | null; cost: number | null; voice: string; heard: 'yes' | 'no' | 'failed' | null; retry: { low: number; high: number } | null; category: string; brand: boolean; rewrite: { low: number; high: number } | null }
export type CardLabels = Record<'useNote' | 'frames' | 'sheets' | 'running' | 'failed' | 'hook' | 'why' | 'take' | 'structure' | 'camera' | 'figures' | 'world' | 'captions' | 'rhythm' | 'sound' | 'lines' | 'psychology' | 'weak' | 'formula' | 'ideas' | 'resolution' | 'use' | 'from' | 'seen' | 'became' | 'firstShots' | 'transcript' | 'jump' | 'noVideo' | 'markHint' | 'costWas' | 'retry' | 'retryBusy' | 'retryCost' | 'retryFail' | 'ideasMissing' | 'ideasWrite' | 'ideasRunning' | 'ideasSome' | 'heardFailed' | 'noBrand' | 'toBrand' | 'ideasAgain' | 'ideasAgainBusy' | 'ideasAgainFail', string>

/** Starts again what did not finish. The button shows that it is working; the page itself shows the progress, because it re-reads while a run is alive. */
function Retry({ id, label, cost, lang, t, ideas = false, quiet = false }: { id: string; label: string; cost: { low: number; high: number } | null; lang: string; t: CardLabels; /** Write the ideas anew although there are some. */ ideas?: boolean; quiet?: boolean }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'fail'>('idle')
  async function go() {
    setState('busy')
    const peek = setTimeout(() => router.refresh(), 4000)
    try {
      const r = await fetch('/api/inspiration/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...(ideas ? { ideas: true } : {}) }) })
      const result = (await r.json().catch(() => null)) as { status?: string; missing?: string } | null
      setState(r.ok && result?.status !== 'failed' && !result?.missing ? 'idle' : 'fail')
    } catch {
      // The connection broke, not the run: it goes on, and the page shows when it is through.
      setState('idle')
    } finally { clearTimeout(peek); router.refresh() }
  }
  return (
    <div className="in-retry">
      <button type="button" className={`btn ${quiet ? 'ghost' : 'primary'} sb${state === 'busy' ? ' is-pending' : ''}`} disabled={state === 'busy'} aria-busy={state === 'busy'} onClick={go}>
        <span className="sb-label">{state === 'busy' ? (ideas ? t.ideasAgainBusy : t.retryBusy) : label}</span>
        <span className="sb-mark" aria-hidden="true">{state === 'busy' ? <i className="sb-spin"></i> : null}</span>
      </button>
      {cost && <p className="note">{t.retryCost.replace('{a}', money(cost.low, lang)).replace('{b}', money(cost.high, lang))}</p>}
      {state === 'fail' && <p role="alert" className="in-fail">{ideas ? t.ideasAgainFail : t.retryFail}</p>}
    </div>
  )
}

/** 1 shared video: the film itself, what makes it work second by second, and the ideas that came out of it. Every time marker jumps the film to that moment. */
export function InspirationCard({ x, lang, t, remove }: { x: InspirationView; lang: string; t: CardLabels; remove: ReactNode }) {
  const film = useRef<HTMLVideoElement>(null)
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' })
  const a = x.analysis
  // A stored file gets a new signed address every time the page data is read again, and the page reads again while a video is being taken apart.
  // The player and the pictures keep the address they started with, so the film never starts over under the viewer.
  const [video, setVideo] = useState(x.video)
  const [sheets, setSheets] = useState(x.sheets)
  if (!video && x.video) setVideo(x.video)
  if (sheets.length === 0 && x.sheets.length > 0) setSheets(x.sheets)
  const jump = (s: number) => { const v = film.current; if (!v) return; v.currentTime = s; void v.play().catch(() => undefined); v.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }
  const mark = (at: number | null | undefined) => at == null ? null : video
    ? <button type="button" className="in-mark" onClick={() => jump(at)} aria-label={t.jump.replace('{t}', clock(at))}>{clock(at)}</button>
    : <span className="in-mark">{clock(at)}</span>
  const text = (title: string, text: string, c: string) => text ? <section className={c} key={title}><h3>{title}</h3><p>{text}</p></section> : null

  return (
    <article className="in-card panel" id={`i-${x.id}`}>
      <div className="in-top">
        <div><h2>{x.title}</h2><p className="note">{date.format(new Date(x.createdAt))} · {t.frames.replace('{n}', String(x.frames))}{x.cost != null ? ` · ${t.costWas.replace('{x}', money(x.cost, lang))}` : ''}</p></div>
        {remove}
      </div>
      {!a ? (x.status === 'analysing'
        ? <p className="in-run"><i className="sb-spin" aria-hidden="true"></i>{t.running}</p>
        : <div className="in-failbox"><p className="in-fail">{t.failed}</p><Retry id={x.id} label={t.retry} cost={x.retry} lang={lang} t={t} /></div>
      ) : (<>
        <div className={`in-body${video ? ' has-film' : ''}`}>
          {/* An address is good for 1 hour. If the kept one has run out, the player takes the fresh one. */}
          {video && <aside className="in-film"><video ref={film} src={a.range ? `${video}#t=${a.range[0]},${a.range[1]}` : video} controls playsInline preload="metadata" onError={() => { if (x.video && x.video !== video) setVideo(x.video) }} /><p className="note">{t.markHint}</p></aside>}
          <div className="in-read">
            {!video && <p className="note">{t.noVideo}</p>}
            <p className="in-sum">{a.summary}</p>
            {x.heard === 'failed' && <p className="note in-heard">{t.heardFailed}</p>}
            {a.hook && <section className="c-coral in-hookbox"><h3>{t.hook} {mark(a.hook.at)}</h3><p>{a.hook.what}</p><p>{a.hook.why}</p></section>}
            <section className="c-teal"><h3>{t.why}</h3><ul>{a.whyItWorks.map((w, i) => <li key={i}>{w.text} {mark(w.at)}</li>)}</ul></section>
            {a.structure.length > 0 && <section className="c-slate"><h3>{t.structure}</h3><ol className="in-beats">{a.structure.map((b, i) => <li key={i}>{mark(b.at)}<div><b>{b.what}</b>{b.job && <span>{b.job}</span>}</div></li>)}</ol></section>}
          </div>
        </div>
        {a.psychology.length > 0 && <section className="c-coral"><h3>{t.psychology}</h3><div className="in-psy">{a.psychology.map((p, i) => <div key={i}><b>{p.name}</b> {mark(p.at)}<p>{p.how}</p></div>)}</div></section>}
        {a.lines.length > 0 && <section className="c-brass"><h3>{t.lines}</h3><ul className="in-lines">{a.lines.map((l, i) => <li key={i}>{mark(l.at)}<div><q>{l.text}</q><span>{l.why}</span></div></li>)}</ul></section>}
        <div className="in-grid">
          {text(t.camera, a.camera, 'c-slate')}
          {text(t.figures, a.figures, 'c-coral')}
          {text(t.world, a.world, 'c-teal')}
          {text(t.captions, a.captions, 'c-brass')}
          {text(t.rhythm, a.rhythm, 'c-slate')}
          {text(t.sound, a.sound, 'c-teal')}
        </div>
        <div className="in-grid">
          {a.formula.length > 0 && <section className="c-teal"><h3>{t.formula}</h3><ol>{a.formula.map((f, i) => <li key={i}>{f}</li>)}</ol></section>}
          <section className="c-brass"><h3>{t.take}</h3><ul>{a.takeaways.map((w, i) => <li key={i}>{w.text} {mark(w.at)}</li>)}</ul></section>
          {a.weak.length > 0 && <section className="c-coral"><h3>{t.weak}</h3><ul>{a.weak.map((w, i) => <li key={i}>{w}</li>)}</ul></section>}
        </div>
        {a.transcript && a.transcript.length > 0 && <details className="in-more"><summary>{t.transcript}</summary><ol className="in-script">{a.transcript.map((l, i) => <li key={i}>{mark(l.at)}<p>{l.speaker && <b>{l.speaker} </b>}{l.text}</p></li>)}</ol></details>}
        {sheets.length > 0 && <details className="in-sheets"><summary>{t.sheets}</summary><div>{sheets.map((u, i) => <img key={i} src={u} alt="" loading="lazy" />)}</div></details>}
        <h3 className="in-ideas-title">{a.ideas.length === 0 || a.ideas.length === 3 ? t.ideas : t.ideasSome}</h3>
        {a.ideas.length === 0 && (x.status === 'analysing'
          ? <p className="in-run"><i className="sb-spin" aria-hidden="true"></i>{t.ideasRunning}</p>
          : !x.brand ? <div className="in-failbox"><p className="in-fail">{t.noBrand}</p><a className="btn primary" href={`/${lang}/knowledge`}>{t.toBrand}</a></div>
          : <div className="in-failbox"><p className="in-fail">{t.ideasMissing}</p><Retry id={x.id} label={t.ideasWrite} cost={x.retry} lang={lang} t={t} /></div>)}
        {a.ideas.length > 0 && x.status !== 'analysing' && (x.brand
          ? <Retry id={x.id} label={t.ideasAgain} cost={x.rewrite} lang={lang} t={t} ideas quiet />
          : <p className="note">{t.noBrand} <a className="gl-link" href={`/${lang}/knowledge`}>{t.toBrand}</a></p>)}
        <ol className="in-ideas">
          {a.ideas.map((idea, i) => (
            <li key={i} className={['c-brass', 'c-teal', 'c-coral'][i % 3]}>
              <span className="nr-no">{i + 1}</span>
              <div>
                {idea.mind && <span className="in-mind">{idea.mind}</span>}
                <h4>{idea.title}</h4>
                {idea.hook && <p className="in-hook">{idea.hook}</p>}
                <p>{idea.concept}</p>
                {idea.figures.length > 0 && <ul className="in-figs">{idea.figures.map((f) => <li key={f.name}><b>{f.name}</b><span>{f.stands}</span></li>)}</ul>}
                {idea.resolution && <p><b>{t.resolution}</b> {idea.resolution}</p>}
                {idea.world && <p><b>{t.world}:</b> {idea.world}</p>}
                {idea.firstShots.length > 0 && <div className="in-shots"><b>{t.firstShots}</b><ol>{idea.firstShots.map((s, k) => <li key={k}>{s}</li>)}</ol></div>}
                {idea.from.length > 0 && <div className="in-from"><b>{t.from}</b>{idea.from.map((f, k) => <div key={k} className="in-fromrow"><div><small>{t.seen} {mark(f.at)}</small><p>{f.seen}</p></div><i aria-hidden="true">→</i><div><small>{t.became}</small><p>{f.became}</p></div></div>)}</div>}
                <form action={develop.bind(null, `${x.id}.${i + 1}`, lang)}><SubmitButton className="btn primary">{t.use}</SubmitButton></form>
                <small className="in-usenote">{t.useNote}</small>
              </div>
            </li>
          ))}
        </ol>
      </>)}
    </article>
  )
}
