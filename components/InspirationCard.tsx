import type { ReactNode } from 'react'
import type { InspirationAnalysis } from '@/lib/inspiration-shared'

export type InspirationView = { id: string; title: string; status: 'analysing' | 'ready' | 'failed'; frames: number; createdAt: string; analysis: InspirationAnalysis | null; sheets: string[] }
type Labels = Record<'frames' | 'sheets' | 'running' | 'failed' | 'why' | 'take' | 'more' | 'structure' | 'figures' | 'world' | 'captions' | 'rhythm' | 'ideas' | 'resolution' | 'use', string>

/** 1 shared video: what makes it work, and the ideas that came out of it. */
export function InspirationCard({ x, lang, t, remove }: { x: InspirationView; lang: string; t: Labels; remove: ReactNode }) {
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' })
  return (
          <article className="in-card panel" id={`i-${x.id}`}>
            <div className="in-top">
              <div><h2>{x.title}</h2><p className="note">{date.format(new Date(x.createdAt))} · {t.frames.replace('{n}', String(x.frames))}</p></div>
              {remove}
            </div>
            {x.sheets.length > 0 && <details className="in-sheets"><summary>{t.sheets}</summary><div>{x.sheets.map((u) => <img key={u} src={u} alt="" loading="lazy" />)}</div></details>}
            {x.status !== 'ready' || !x.analysis ? <p className="in-fail">{x.status === 'analysing' ? t.running : t.failed}</p> : (<>
              <p className="in-sum">{x.analysis.summary}</p>
              <div className="in-grid">
                <section className="c-teal"><h3>{t.why}</h3><ul>{x.analysis.whyItWorks.map((w) => <li key={w}>{w}</li>)}</ul></section>
                <section className="c-brass"><h3>{t.take}</h3><ul>{x.analysis.takeaways.map((w) => <li key={w}>{w}</li>)}</ul></section>
              </div>
              <details className="in-more">
                <summary>{t.more}</summary>
                {x.analysis.structure.length > 0 && <section className="c-slate"><h3>{t.structure}</h3><ol className="in-beats">{x.analysis.structure.map((b, i) => <li key={i}><span>{b.at}</span>{b.what}</li>)}</ol></section>}
                <div className="in-grid">
                  <section className="c-coral"><h3>{t.figures}</h3><p>{x.analysis.figures}</p></section>
                  <section className="c-teal"><h3>{t.world}</h3><p>{x.analysis.world}</p></section>
                  <section className="c-brass"><h3>{t.captions}</h3><p>{x.analysis.captions}</p></section>
                  <section className="c-slate"><h3>{t.rhythm}</h3><p>{x.analysis.rhythm}</p></section>
                </div>
              </details>
              <h3 className="in-ideas-title">{t.ideas}</h3>
              <ol className="in-ideas">
                {x.analysis.ideas.map((idea, i) => (
                  <li key={idea.title} className={['c-brass', 'c-teal', 'c-coral'][i % 3]}>
                    <span className="nr-no">{i + 1}</span>
                    <div>
                      <h4>{idea.title}</h4>
                      <p className="in-hook">{idea.hook}</p>
                      <p>{idea.concept}</p>
                      {idea.figures.length > 0 && <ul className="in-figs">{idea.figures.map((f) => <li key={f.name}><b>{f.name}</b><span>{f.stands}</span></li>)}</ul>}
                      <p><b>{t.resolution}</b> {idea.resolution}</p>
                      <p><b>{t.world}:</b> {idea.world}</p>
                      <a className="btn primary" href={`/${lang}/write?idea=${x.id}.${i + 1}#stage-1`}>{t.use}</a>
                    </div>
                  </li>
                ))}
              </ol>
            </>)}
          </article>
  )
}
