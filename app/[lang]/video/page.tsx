import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { planBlocks, blockPrompt, masterPrompt } from '@/lib/blocks'
import { formatSeconds, listShots } from '@/lib/shots'
import { videoModels } from '@/lib/models'
import { CopyButton } from '@/components/CopyButton'

export const instant = false

const fill = (s: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)

const MAX = 30
const CREDITS_PER_SECOND_DRAFT = 35

export default async function VideoPage({ searchParams }: PageProps<'/[lang]/video'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const shots = await listShots()
  const blocks = planBlocks(shots)
  const totalDuration = shots.reduce((sum, s) => sum + s.dur, 0)
  const t = dict.video
  const sp = await searchParams
  const vm = videoModels.find((m) => m.id === sp.vm) ?? videoModels[0]
  const draft = sp.q !== 'final'
  const href = (vmId: string, q: string) => `/${lang}/video?vm=${vmId}&q=${q}`
  const modelLine = `Model: ${vm.name}${draft ? ' Draft' : ''}. Aspect ratio: 16:9.`
  const sec = (n: number) => formatSeconds(n, lang)
  const credits = new Intl.NumberFormat(lang).format(Math.round((totalDuration * CREDITS_PER_SECOND_DRAFT) / 100) * 100)

  return (
    <section className="screen" id="video">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_video.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_video.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        <div className="shotgrid">
          <div className="stack">
            <article className="panel block">
              <div>
                <div className="note" style={{ marginBottom: 8 }}>{t.model}</div>
                <div className="models">
                  {videoModels.map((m) => (
                    <Link key={m.id} className={`model${m.id === vm.id ? ' on' : ''}`} href={href(m.id, draft ? 'draft' : 'final')} scroll={false} style={{ textDecoration: 'none' }}>
                      <b>{m.name}</b><span>{m.range}, {m.maxRes}</span>
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <div className="note" style={{ marginBottom: 8 }}>{t.quality}</div>
                <div className="filters">
                  <Link className={draft ? 'on' : undefined} href={href(vm.id, 'draft')} scroll={false}>{t.draft}</Link>
                  <Link className={!draft ? 'on' : undefined} href={href(vm.id, 'final')} scroll={false}>{t.final}</Link>
                </div>
              </div>
              <p className="note">{fill(t.sum, { n: blocks.length, dur: sec(totalDuration) })}. {draft && fill(t.cost, { c: credits })}</p>
            </article>

            {blocks.map((b) => {
              const text = blockPrompt(b, modelLine, shots.length)
              const lines = b.shots.filter((s) => s.vo)
              return (
                <article className="panel block" key={b.no} id={`block-${b.no}`}>
                  <div className="top2">
                    <h2>{fill(t.block, { n: b.no })}</h2>
                    <div className="actions"><CopyButton text={text} label={t.copy} done={t.copied} /></div>
                  </div>
                  <div className="sub">
                    <span><b>{fill(t.shots, { a: b.from, b: b.to })}</b></span><span>{sec(b.total)}</span>
                    {b.total > MAX && <span className="chip s-korrigieren">{fill(t.tooLong, { model: vm.name })}</span>}
                    {b.total < vm.min && <span className="chip s-pruefung">{fill(t.tooShort, { model: vm.name, min: sec(vm.min) })}</span>}
                  </div>
                  <div>
                    <div className="note" style={{ marginBottom: 8 }}>{t.cuts}</div>
                    <div className="trim" role="img" aria-label={t.cuts} style={{ height: 'auto', minHeight: 40 }}>
                      {b.cuts.map((c, i) => (
                        <Link key={c.shot} href={`/${lang}/shots/${c.shot}`} title={`Shot ${c.shot}: ${sec(c.start)} – ${sec(c.end)}`}
                          style={{ flex: c.end - c.start, display: 'grid', placeItems: 'center', padding: '8px 4px', textDecoration: 'none', background: i % 2 ? 'var(--surface2)' : 'var(--teal)', color: i % 2 ? 'var(--ink)' : 'var(--bg)' }}>
                          {c.shot}
                        </Link>
                      ))}
                    </div>
                    <p className="note" style={{ marginTop: 8 }}>{b.cuts.map((c) => `Shot ${c.shot}: ${sec(c.start)} – ${sec(c.end)}`).join(' · ')}</p>
                  </div>
                  <div>
                    <div className="note" style={{ marginBottom: 8 }}>{t.upload}</div>
                    <div className="rulechips">{b.refs.map((r) => <span key={r}>{r}</span>)}</div>
                    {b.missing.length > 0 && <p className="note" style={{ marginTop: 8 }}>{t.missing}: {b.missing.join(', ')}</p>}
                  </div>
                  {lines.length > 0 && (
                    <div>
                      <div className="note" style={{ marginBottom: 8 }}>{t.dialogue}</div>
                      {lines.map((s) => <p key={s.no}><b>Shot {s.no}:</b> {s.vo}</p>)}
                    </div>
                  )}
                  <details className="help"><summary>{t.show}</summary><div className="promptbox" style={{ whiteSpace: 'pre-wrap', marginTop: 10 }}>{text}</div></details>
                </article>
              )
            })}
          </div>
          <aside className="sidepanel">
            <div className="panel sp">
              <h3>{t.howTitle}</h3>
              <ol className="steps">
                {[t.how1, t.how2, t.how3, t.how4].map((x, i) => (
                  <li key={i}><a><span className="d2">{i + 1}</span><span className="sl" style={{ whiteSpace: 'normal' }}>{x}</span></a></li>
                ))}
              </ol>
            </div>
            <div className="panel sp"><p className="note">{fill(t.promptSrc, { name: masterPrompt.name })}</p><p className="note">{t.auto}</p></div>
          </aside>
        </div>
      </div>
    </section>
  )
}
