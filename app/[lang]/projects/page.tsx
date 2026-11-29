import { getDictionary, getLocale } from '../dictionaries'
import { listProjectCards } from '@/lib/projects'
import { formatSeconds } from '@/lib/shots'
import { SubmitButton } from '@/components/SubmitButton'
import { open, create, rename, archive, restore } from './actions'

export const instant = false

const fill = (s: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)

export default async function ProjectsPage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.projects
  const cards = await listProjectCards()
  const live = cards.filter((c) => !c.archived_at)
  const old = cards.filter((c) => c.archived_at)
  const df = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' })
  const card = (c: (typeof cards)[number]) => (
    <article className={`pj-card${c.active ? ' is-active' : ''}`} key={c.id}>
      <div className="pj-cover">{c.cover ? <img src={c.cover} alt="" loading="lazy" /> : <span>{t.noCover}</span>}{c.active && <em>{t.active}</em>}</div>
      <div className="pj-body">
        <h2>{c.title}</h2>
        <p className="note">{c.shots > 0 ? fill(t.state, { a: c.approved, n: c.shots, s: formatSeconds(c.seconds, lang) }) : t.empty} · {fill(t.since, { d: df.format(new Date(c.created_at)) })}</p>
        {c.shots > 0 && <div className="pj-bar" aria-hidden="true"><i style={{ width: `${Math.round((c.approved / c.shots) * 100)}%` }}></i></div>}
        <div className="pj-acts">
          {c.archived_at
            ? <form action={restore.bind(null, c.id)}><SubmitButton className="btn primary">{t.restore}</SubmitButton></form>
            : <>
              {!c.active && <form action={open.bind(null, c.id, lang)}><SubmitButton className="btn primary">{t.open}</SubmitButton></form>}
              <details className="pj-more">
                <summary>{t.more}</summary>
                <form action={rename.bind(null, c.id)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  <input className="input" name="title" defaultValue={c.title} aria-label={t.name} style={{ flex: '1 1 12rem', minWidth: 0 }} required />
                  <SubmitButton>{t.rename}</SubmitButton>
                </form>
                {live.length > 1 && <form action={archive.bind(null, c.id)} style={{ marginTop: 8 }}><SubmitButton>{t.archive}</SubmitButton></form>}
              </details>
            </>}
        </div>
      </div>
    </article>
  )
  return (
    <section className="screen" id="projekte">
      <div className="wrap">
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        <div className="pj-grid">
          {live.map(card)}
          <article className="pj-card pj-new">
            <div className="pj-body">
              <h2>{t.newTitle}</h2>
              <p className="note">{t.newText}</p>
              <form action={create.bind(null, lang)} style={{ display: 'grid', gap: 10, marginTop: 8 }}>
                <div className="field"><label htmlFor="pj-title">{t.name}</label><input className="input" id="pj-title" name="title" required maxLength={200} /></div>
                <div className="field"><label htmlFor="pj-sec">{t.length}</label><input className="input" id="pj-sec" name="seconds" type="number" min={5} max={3600} step={1} placeholder="90" /></div>
                <SubmitButton className="btn primary" style={{ justifySelf: 'start' }}>{t.createBtn}</SubmitButton>
              </form>
            </div>
          </article>
        </div>
        {old.length > 0 && <><h2 style={{ marginTop: '2.5rem' }}>{t.archiveTitle}</h2><p className="note">{t.archiveText}</p><div className="pj-grid">{old.map(card)}</div></>}
      </div>
    </section>
  )
}
