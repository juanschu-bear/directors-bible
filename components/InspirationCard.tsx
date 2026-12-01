'use client'

import { useRef, type ReactNode } from 'react'
import { clock, money, type InspirationAnalysis } from '@/lib/inspiration-shared'

export type InspirationView = { id: string; title: string; status: 'analysing' | 'ready' | 'failed'; frames: number; createdAt: string; analysis: InspirationAnalysis | null; sheets: string[]; video: string | null; cost: number | null }
export type CardLabels = Record<'frames' | 'sheets' | 'running' | 'failed' | 'hook' | 'why' | 'take' | 'structure' | 'camera' | 'figures' | 'world' | 'captions' | 'rhythm' | 'sound' | 'lines' | 'psychology' | 'weak' | 'formula' | 'ideas' | 'resolution' | 'use' | 'from' | 'seen' | 'became' | 'firstShots' | 'transcript' | 'jump' | 'noVideo' | 'markHint' | 'costWas', string>

/** 1 shared video: the film itself, what makes it work second by second, and the ideas that came out of it. Every time marker jumps the film to that moment. */
export function InspirationCard({ x, lang, t, remove }: { x: InspirationView; lang: string; t: CardLabels; remove: ReactNode }) {
  const film = useRef<HTMLVideoElement>(null)
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' })
  const a = x.analysis
  const jump = (s: number) => { const v = film.current; if (!v) return; v.currentTime = s; void v.play().catch(() => undefined); v.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }
  const mark = (at: number | null | undefined) => at == null ? null : x.video
    ? <button type="button" className="in-mark" onClick={() => jump(at)} aria-label={t.jump.replace('{t}', clock(at))}>{clock(at)}</button>
    : <span className="in-mark">{clock(at)}</span>
  const text = (title: string, text: string, c: string) => text ? <section className={c} key={title}><h3>{title}</h3><p>{text}</p></section> : null

  return (
    <article className="in-card panel" id={`i-${x.id}`}>
      <div className="in-top">
        <div><h2>{x.title}</h2><p className="note">{date.format(new Date(x.createdAt))} · {t.frames.replace('{n}', String(x.frames))}{x.cost != null ? ` · ${t.costWas.replace('{x}', money(x.cost, lang))}` : ''}</p></div>
        {remove}
      </div>
      {x.status !== 'ready' || !a ? <p className="in-fail">{x.status === 'analysing' ? t.running : t.failed}</p> : (<>
        <div className={`in-body${x.video ? ' has-film' : ''}`}>
          {x.video && <aside className="in-film"><video ref={film} src={a.range ? `${x.video}#t=${a.range[0]},${a.range[1]}` : x.video} controls playsInline preload="metadata" /><p className="note">{t.markHint}</p></aside>}
          <div className="in-read">
            {!x.video && <p className="note">{t.noVideo}</p>}
            <p className="in-sum">{a.summary}</p>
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
        {x.sheets.length > 0 && <details className="in-sheets"><summary>{t.sheets}</summary><div>{x.sheets.map((u) => <img key={u} src={u} alt="" loading="lazy" />)}</div></details>}
        <h3 className="in-ideas-title">{t.ideas}</h3>
        <ol className="in-ideas">
          {a.ideas.map((idea, i) => (
            <li key={i} className={['c-brass', 'c-teal', 'c-coral'][i % 3]}>
              <span className="nr-no">{i + 1}</span>
              <div>
                <h4>{idea.title}</h4>
                <p className="in-hook">{idea.hook}</p>
                <p>{idea.concept}</p>
                {idea.figures.length > 0 && <ul className="in-figs">{idea.figures.map((f) => <li key={f.name}><b>{f.name}</b><span>{f.stands}</span></li>)}</ul>}
                <p><b>{t.resolution}</b> {idea.resolution}</p>
                <p><b>{t.world}:</b> {idea.world}</p>
                {idea.firstShots.length > 0 && <div className="in-shots"><b>{t.firstShots}</b><ol>{idea.firstShots.map((s, k) => <li key={k}>{s}</li>)}</ol></div>}
                {idea.from.length > 0 && <div className="in-from"><b>{t.from}</b>{idea.from.map((f, k) => <div key={k} className="in-fromrow"><div><small>{t.seen} {mark(f.at)}</small><p>{f.seen}</p></div><i aria-hidden="true">→</i><div><small>{t.became}</small><p>{f.became}</p></div></div>)}</div>}
                <a className="btn primary" href={`/${lang}/write?idea=${x.id}.${i + 1}#stage-1`}>{t.use}</a>
              </div>
            </li>
          ))}
        </ol>
      </>)}
    </article>
  )
}
