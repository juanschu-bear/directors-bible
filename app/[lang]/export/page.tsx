import { SubmitButton } from '@/components/SubmitButton'
import { getDictionary, getLocale } from '../dictionaries'
import { listShots } from '@/lib/shots'
import { plannerExcerpt } from '@/lib/exports'
import { CopyButton } from '@/components/CopyButton'

export const instant = false

export default async function ExportPage({ searchParams }: PageProps<'/[lang]/export'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.export
  const shots = await listShots()
  const sp = await searchParams
  const clamp = (v: unknown, fallback: number) => {
    const n = Number(v)
    return Number.isInteger(n) && n >= 1 && n <= shots.length ? n : fallback
  }
  const a = clamp(sp.from, 1)
  const b = Math.max(a, clamp(sp.to, Math.min(4, shots.length)))
  const picked = shots.filter((s) => s.no >= a && s.no <= b)
  const text = plannerExcerpt(picked)
  const numbers = picked.map((s) => s.no).join(',')
  const options = shots.map((s) => <option key={s.no} value={s.no}>{s.no}</option>)

  return (
    <section className="screen" id="export">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_export.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_export.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        <div className="shotgrid">
          <div className="stack">
            <article className="panel block">
              <form method="get" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'end' }}>
                <div className="field"><label htmlFor="from">{t.from}</label><select className="input" id="from" name="from" defaultValue={a}>{options}</select></div>
                <div className="field"><label htmlFor="to">{t.to}</label><select className="input" id="to" name="to" defaultValue={b}>{options}</select></div>
                <SubmitButton className="btn ghost">{t.show}</SubmitButton>
              </form>
              <div className="top2">
                <h2>{t.excerpt.replace('{a}', String(a)).replace('{b}', String(b))}</h2>
                <div className="actions">
                  {/* File download from an API route, so a plain link is correct here. */}
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a className="btn ghost" href={`/api/exports?format=txt&shots=${numbers}`} download>{t.txt}</a>
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a className="btn ghost" href={`/api/exports?format=pdf&shots=${numbers}`} download>{t.pdf}</a>
                  <CopyButton text={text} label={t.copy} done={t.copied} />
                </div>
              </div>
              <div className="promptbox" style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
            </article>
          </div>
          <aside className="sidepanel">
            <div className="panel sp">
              <h3>{t.csvTitle}</h3>
              <p className="note">{t.csvNote.replace('{n}', String(shots.length))}</p>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <div className="row"><a className="btn primary" href="/api/exports?format=csv" download>{t.csv}</a>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a className="btn ghost" href="/api/exports?format=xlsx" download>{t.xlsx}</a></div>
            </div>
            <div className="panel sp">
              <h3>{t.zipTitle}</h3>
              <p className="note">{t.zipNote}</p>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a className="btn ghost" href="/api/exports?format=zip" download>{t.zip}</a>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
