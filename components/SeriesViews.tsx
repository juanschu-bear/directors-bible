import Link from 'next/link'
import type { CSSProperties } from 'react'
import { SubmitButton } from './SubmitButton'
import { clock } from '@/lib/moments/shared'
import { CAPTION_STYLES } from '@/lib/series/captions'
import type { SeriesItemView } from '@/lib/series/data'
import type { SeriesSettings } from '@/lib/series/plan'

import type de from '@/app/[lang]/dictionaries/de.json'

type T = typeof de.series
/** A word of the page looked up by a key that comes from the data (a status). */
const say = (t: T, key: string) => ((t as unknown as Record<string, unknown>)[key] as string | undefined) ?? key
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
type Source = { id: string; name: string; folder: string; duration: number; thumb: string | null; read: boolean; moments: number; hooks: number }

/** The order form: what to cut from, how many, how long, in which format and with which captions and music. Plain inputs, so it works without JavaScript. */
export function SeriesForm({ lang, t, projectId, sources, music, defaultTitle, action }: { lang: string; t: T; projectId: string; sources: Source[]; music: { id: string; name: string }[]; defaultTitle: string; action: (form: FormData) => Promise<void> }) {
  const read = sources.filter((s) => s.read)
  return (
    <form action={action} className="se-form panel">
      <input type="hidden" name="projectId" value={projectId} />
      <div className="se-row"><label className="se-l" htmlFor="se-title">{t.name}</label><input id="se-title" name="title" defaultValue={defaultTitle} maxLength={120} required /></div>

      <fieldset className="se-set">
        <legend>{t.material}</legend>
        {read.length === 0 ? <p className="note">{t.noneRead} <Link href={`/${lang}/material`}>{t.toMaterial}</Link></p> : (
          <ul className="se-clips">
            {sources.map((s) => (
              <li key={s.id} className={s.read ? '' : 'off'}>
                <label>
                  <input type="checkbox" name="clip" value={s.id} defaultChecked={s.read} disabled={!s.read} />
                  <span className="se-thumb">{s.thumb && <img src={s.thumb} alt="" loading="lazy" />}<i>{clock(s.duration)}</i></span>
                  <span className="se-cn"><b>{s.name}</b><small>{s.read ? `${fill(t.clipMoments, { n: s.moments })}${s.hooks ? `, ${fill(t.clipHooks, { n: s.hooks })}` : ''}` : t.notRead}</small></span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <div className="se-grid">
        <fieldset className="se-set"><legend>{t.count}</legend>
          <div className="se-chips">{[5, 10, 20, 30].map((n) => <label key={n} className="se-chip"><input type="radio" name="count" value={n} defaultChecked={n === 20} /><span>{n}</span></label>)}</div>
        </fieldset>
        <fieldset className="se-set"><legend>{t.length}</legend>
          <div className="se-chips">{Object.entries(t.lengths).map(([k, v]) => <label key={k} className="se-chip"><input type="radio" name="length" value={k} defaultChecked={k === '15-30'} /><span>{v}</span></label>)}</div>
        </fieldset>
        <fieldset className="se-set"><legend>{t.format}</legend>
          <div className="se-chips">{Object.entries(t.formats).map(([k, v]) => <label key={k} className="se-chip se-fmt"><input type="radio" name="format" value={k} defaultChecked={k === '9:16'} /><span><i className={`f-${k.replace(':', '-')}`} aria-hidden="true"></i>{v}</span></label>)}</div>
        </fieldset>
        <fieldset className="se-set"><legend>{t.fit}</legend>
          <div className="se-chips">{Object.entries(t.fits).map(([k, v]) => <label key={k} className="se-chip"><input type="radio" name="fit" value={k} defaultChecked={k === 'cover'} /><span>{v}</span></label>)}</div>
        </fieldset>
      </div>

      <fieldset className="se-set"><legend>{t.styles}</legend>
        <div className="se-styles">
          {CAPTION_STYLES.map((s) => (
            <label key={s} className={`se-style s-${s}`}>
              <input type="checkbox" name="styles" value={s} defaultChecked={s === 'headline' || s === 'single'} />
              <span className="se-shot"><img src={`/series/style-${s}.jpg`} alt="" loading="lazy" /></span>
              <b>{t.styleNames[s]}</b><small>{t.styleNotes[s]}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="se-grid">
        <div className="se-row"><label className="se-l" htmlFor="se-music">{t.music}</label>
          <select id="se-music" name="musicId" defaultValue={music[0]?.id ?? ''}><option value="">{t.noMusic}</option>{music.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        </div>
        <fieldset className="se-set"><legend>{t.gain}</legend>
          <div className="se-chips">{Object.entries(t.gains).map(([k, v]) => <label key={k} className="se-chip"><input type="radio" name="musicGain" value={k} defaultChecked={k === '0.35'} /><span>{v}</span></label>)}</div>
        </fieldset>
      </div>

      <div className="se-go"><SubmitButton className="btn primary" disabled={read.length === 0}>{t.plan}</SubmitButton><p className="note">{t.planNote}</p></div>
    </form>
  )
}

export function SeriesList({ lang, t, list }: { lang: string; t: T; list: { id: string; title: string; status: string; createdAt: string; total: number; ready: number; failed: number }[] }) {
  if (list.length === 0) return <p className="note">{t.none}</p>
  return (
    <ul className="se-list">
      {list.map((s) => (
        <li key={s.id}>
          <Link href={`/${lang}/material/series/${s.id}`} className={`se-li st-${s.status}`}>
            <span className="se-ring" style={{ '--p': s.total ? s.ready / s.total : 0 } as CSSProperties} aria-hidden="true"><i>{s.ready}</i></span>
            <span><b>{s.title}</b><small>{say(t, s.status)} · {fill(t.made, { a: s.ready, n: s.total })}{s.failed ? ` · ${fill(t.failedN, { n: s.failed })}` : ''}</small></span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** 1 series: its settings, the plan item by item, and how far the cutting is. */
export function SeriesPlan({ lang, t, title, status, settings, items, clipNames, start, toggle, retry }: {
  lang: string; t: T; title: string; status: string; settings: SeriesSettings; items: SeriesItemView[]; clipNames: Map<string, string>
  start: (() => Promise<void>) | null; toggle: (id: string) => () => Promise<void>; retry: (id: string) => () => Promise<void>
}) {
  const live = items.filter((i) => i.status !== 'dropped')
  const ready = live.filter((i) => i.status === 'ready').length
  const planned = items.filter((i) => i.status === 'planned').length
  return (
    <section className="screen se-page">
      <div className="wrap">
        <Link className="mm-back" href={`/${lang}/material/series`}><span aria-hidden="true">←</span> {t.back}</Link>
        <div className="mm-top">
          <div>
            <h1>{title}</h1>
            <div className="mm-facts">
              <span>{fill(t.made, { a: ready, n: live.length })}</span>
              <span>{fill(t.range, { a: settings.minS, b: `${settings.maxS} s` })}</span>
              <span>{t.formats[settings.format as keyof T['formats']]}</span>
              {settings.styles.map((s) => <span key={s} className={`se-tag s-${s}`}>{t.styleNames[s as keyof T['styleNames']]}</span>)}
            </div>
          </div>
          {status === 'planned' && start && planned > 0 && (
            <form action={start} className="se-start"><SubmitButton className="btn primary">{planned === 1 ? t.cut1 : fill(t.cut, { n: planned })}</SubmitButton><p className="note">{t.cutNote}</p></form>
          )}
        </div>
        {status !== 'planned' && <div className="se-bar" role="progressbar" aria-valuenow={ready} aria-valuemax={live.length} aria-label={fill(t.progress, { a: ready, n: live.length })}><i style={{ width: `${live.length ? (ready / live.length) * 100 : 0}%` }}></i><span>{fill(t.progress, { a: ready, n: live.length })}</span></div>}
        <ol className="se-items">
          {items.map((it) => (
            <li key={it.id} className={`se-item st-${it.status} s-${it.style}`}>
              <div className={`se-media f-${settings.format.replace(':', '-')}`}>
                {it.video ? <video src={it.video} poster={it.thumb ?? undefined} controls playsInline preload="none" /> : it.thumb ? <img src={it.thumb} alt="" loading="lazy" /> : null}
                {!it.video && it.board && <span className="se-board">{it.style === 'cinema' ? it.board : it.board.toUpperCase()}</span>}
                <span className="se-num">{it.position + 1}</span>
                <span className={`se-st st-${it.status}`}>{say(t, it.status === 'rendering' ? 'itemRendering' : it.status)}</span>
              </div>
              <div className="se-body">
                <b>{it.title}</b>
                <small>{clock(it.duration)} · <span className={`se-tag s-${it.style}`}>{t.styleNames[it.style as keyof T['styleNames']]}</span>{it.kind === 'montage' ? ` · ${t.montage}` : it.parts.length > 1 ? ` · ${fill(t.parts, { n: it.parts.length })}` : ''}</small>
                {it.variantOf !== null && <small className="se-again">{fill(t.again, { n: it.variantOf + 1 })}</small>}
                <span className="se-parts" aria-hidden="true">{it.parts.map((p, i) => <i key={i} title={`${clipNames.get(p.clipId) ?? ''} ${fill(t.range, { a: clock(p.from), b: clock(p.to) })}`} style={{ flexGrow: p.to - p.from }}>{clock(p.from)}</i>)}</span>
                <div className="se-act">
                  {(it.status === 'planned' || it.status === 'dropped') && status === 'planned' && <form action={toggle(it.id)}><SubmitButton className="gl-link">{it.status === 'planned' ? t.drop : t.keep}</SubmitButton></form>}
                  {it.status === 'failed' && <form action={retry(it.id)}><SubmitButton className="gl-link">{t.retry}</SubmitButton></form>}
                  {it.status === 'ready' && <Link className="gl-link" href={`/${lang}/gallery`}>{t.toGallery}</Link>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
