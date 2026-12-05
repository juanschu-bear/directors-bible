import { SubmitButton } from '@/components/SubmitButton'
import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { listAssets, listOrphanReferences } from '@/lib/assets'
import { loc } from '@/lib/loc'
import { UploadDrop } from '@/components/UploadDrop'
import { addAsset, removeAsset, clearView, reconnect } from './actions'
import { catalog, pick } from '@/lib/catalog'
import { getProjectId } from '@/lib/projects'
import { CharacterViewsButton } from '@/components/CharacterViewsButton'
import { listJobs } from '@/lib/production'
import { AutoRefresh } from '@/components/AutoRefresh'

export const instant = false

export default async function WorldPage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.world
  const [assets, imageModels, projectId, jobs, orphans] = await Promise.all([listAssets(), catalog('image'), getProjectId(), listJobs(), listOrphanReferences()])
  // Views with a job that is still running: the slot says so and the button stays away, so nobody starts it twice.
  const running = new Set(jobs.filter((j) => j.asset_view_id && !['complete', 'failed', 'needs_juan', 'quoted', 'cancelled'].includes(j.status)).map((j) => j.asset_view_id as string))
  const g = dict.gen
  // Seedream 5.5 is Juan's default image model (spec D6).
  const charModel = imageModels.find((m) => m.id.includes('seedream-5-5')) ?? imageModels[0]
  const ts = dict.shot
  const ratios = charModel ? { character: pick(charModel.aspectRatios, ['2:3', '3:4', '9:16']), location: pick(charModel.aspectRatios, ['16:9', '3:2', '4:3']), prop: pick(charModel.aspectRatios, ['1:1', '4:3', '3:2']) } : null
  const world = charModel && ratios ? { projectId, model: charModel.id, resolution: pick(charModel.resolutions, ['2k', '1k']), ratios } : null
  const genLabels = { quoting: g.quoting, confirm: g.confirm, cancel: g.cancel, started: g.started, error: t.genNeed, unknown: dict.production.priceUnknown, none: t.genNone }
  // What 1 press on "everything" would create: every image slot that is empty and not running, of elements that have a description to draw from.
  const open = assets.reduce((n, a) => n + (a.kind === 'character' || (a.prompt || a.description || '').trim() ? (a.views.length === 0 && a.kind !== 'character' ? 1 : a.views.filter((v) => !v.signedUrl && !running.has(v.id)).length) : 0), 0)
  const labels = { title: t.viewUpload, sub: '', choose: ts.choose, uploading: ts.uploading, error: ts.uploadError, tooBig: ts.tooBig }
  const viewName: Record<string, string> = { front: t.front, side: t.side, back: t.back, 'full body': t.full, 'face close-up': t.face, main: t.image, overview: t.image, 'required reference': t.image, '3-panel sheet': t.sheet3 }
  const order = ['front', 'side', 'back', 'full body', 'face close-up', 'main']
  const rank = (v: string) => (order.indexOf(v) === -1 ? 99 : order.indexOf(v))
  const standard = ['front', 'side', 'back', 'full body', 'face close-up']
  const kinds = [['location', t.places], ['character', t.chars], ['prop', t.props]] as const

  return (
    <section className="screen" id="welt">
      {running.size > 0 && <AutoRefresh seconds={8} />}
      <div className="banner">
        <img className="only-light" src="/banners/b_light_world.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_world.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.libraryLead}</p></div></div>
        {world && open > 0 && (
          <div className="pickbox" style={{ marginBottom: '1.5rem', padding: '1.25rem 1.5rem', display: 'grid', gap: 10 }}>
            <h2 style={{ margin: 0 }}>{t.genAllTitle.replace('{n}', String(open))}</h2>
            <p className="note" style={{ margin: 0 }}>{t.genAllLead}</p>
            <CharacterViewsButton locale={lang} action="world" primary input={world} labels={{ ...genLabels, quote: t.genAll, max: t.genAllMax }} />
          </div>
        )}
        {orphans.length > 0 && (
          <div className="pickbox" style={{ borderColor: 'var(--coral)', marginBottom: '1.5rem', padding: '1.25rem 1.5rem' }}>
            <h2 style={{ marginTop: 0 }}>{t.orphTitle}</h2>
            <p className="note">{t.orphLead}</p>
            {orphans.map((o) => {
              const options = assets.filter((a) => a.kind === o.kind)
              return (
                <form key={o.assetId} action={reconnect.bind(null, o.assetId)} style={{ display: 'flex', flexWrap: 'wrap', gap: '.75rem', alignItems: 'center', padding: '.75rem 0', borderTop: '1px solid var(--line)' }}>
                  <div style={{ flex: '1 1 16rem', minWidth: 0 }}>
                    <strong>{loc(o.name_i18n as Parameters<typeof loc>[0], lang, o.name)}</strong>
                    <p className="note" style={{ margin: 0 }}>{t.orphUsed.replace('{x}', o.shots.join(', '))}</p>
                  </div>
                  {options.length > 0 ? (
                    <>
                      <label style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>{t.orphPick}
                        <select className="input" name="to" required defaultValue="" style={{ minWidth: '14rem' }}>
                          <option value="" disabled>{t.orphChoose}</option>
                          {options.map((a) => <option key={a.id} value={a.id}>{loc(a.name_i18n, lang, a.name)}</option>)}
                        </select>
                      </label>
                      <SubmitButton className="btn primary">{t.orphDo}</SubmitButton>
                    </>
                  ) : <p className="note">{t.orphNone}</p>}
                </form>
              )
            })}
          </div>
        )}
        <div className="shotgrid">
          <div className="stack">
            {assets.length === 0 && <p className="note">{t.empty}</p>}
            {kinds.map(([kind, title]) => {
              const list = assets.filter((a) => a.kind === kind)
              if (list.length === 0) return null
              return (
                <div key={kind} style={{ display: 'grid', gap: 18 }}>
                  <h2>{title}</h2>
                  {list.map((a) => {
                    const views = [...a.views].sort((x, y) => rank(x.view) - rank(y.view))
                    const have = views.filter((v) => v.signedUrl).length
                    const desc = loc(a.description_i18n, lang, a.description)
                    const wide = kind !== 'character'
                    return (
                      <div className="panel sheet" key={a.id} style={{ marginBottom: 0 }}>
                        <div className="who">
                          <h3>{loc(a.name_i18n, lang, a.name)}</h3>
                          {desc && <p>{desc}</p>}
                          <p className="note">{`${have} / ${views.length}`}</p>
                          {a.used_in_shots.length > 0 && (
                            <p className="note">{t.usedShots.split('{x}')[0]}{a.used_in_shots.map((n, i) => <span key={n}>{i > 0 && ', '}<Link href={`/${lang}/shots/${n}`}>{n}</Link></span>)}{t.usedShots.split('{x}')[1]}</p>
                          )}
                          {kind === 'character' && charModel && views.some((v) => standard.includes(v.view) && !v.signedUrl) && !views.some((v) => running.has(v.id)) && (
                            <>
                              <CharacterViewsButton locale={lang}
                                input={{ projectId, assetId: a.id, model: charModel.id, resolution: pick(charModel.resolutions, ['2k', '1k']), aspectRatio: pick(charModel.aspectRatios, ['2:3', '3:4', '9:16']) }}
                                labels={{ quote: t.genViews, quoting: g.quoting, max: t.genMax, confirm: g.confirm, cancel: g.cancel, started: g.started, error: t.genNeed, unknown: dict.production.priceUnknown }} />
                            </>
                          )}
                          {kind !== 'character' && world && (a.prompt || a.description || '').trim() && (views.length === 0 || views.some((v) => !v.signedUrl)) && !views.some((v) => running.has(v.id)) && (
                            <CharacterViewsButton locale={lang} action="world" input={{ ...world, assetId: a.id }} labels={{ ...genLabels, quote: t.genOne, max: t.genOneMax }} />
                          )}
                          {kind !== 'character' && !(a.prompt || a.description || '').trim() && <p className="note">{t.genNoText}</p>}
                          {views.some((v) => running.has(v.id)) && <p className="note" role="status"><span className="chip s-prompt">{t.genRunning.replace('{n}', String(views.filter((v) => running.has(v.id)).length))}</span></p>}
                          <form action={removeAsset.bind(null, a.id)}><SubmitButton className="btn ghost" style={{ fontSize: '.85rem' }}>{t.delete}</SubmitButton></form>
                        </div>
                        <div className="views" style={wide ? { gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))' } : undefined}>
                          {views.map((v) => (
                            <div className="view" key={v.id}>
                              {v.signedUrl
                                ? <div className="f" style={wide ? { aspectRatio: '16/9' } : undefined}><img src={v.signedUrl} alt="" /></div>
                                : <div className="f miss" style={wide ? { aspectRatio: '16/9' } : undefined}>{running.has(v.id) ? t.viewRunning : `${viewName[v.view] ?? v.view} ${t.missingView}`}</div>}
                              <b>{viewName[v.view] ?? v.view}</b>
                              {running.has(v.id) && v.signedUrl && <span className="note">{t.viewRunning}</span>}
                              {kind === 'character' && charModel && v.signedUrl && !running.has(v.id) && standard.includes(v.view) && (
                                <CharacterViewsButton locale={lang}
                                  input={{ projectId, assetId: a.id, viewId: v.id, model: charModel.id, resolution: pick(charModel.resolutions, ['2k', '1k']), aspectRatio: pick(charModel.aspectRatios, ['2:3', '3:4', '9:16']) }}
                                  labels={{ quote: t.regen, quoting: g.quoting, max: t.regenMax, confirm: g.confirm, cancel: g.cancel, started: g.started, error: t.genNeed, unknown: dict.production.priceUnknown }} />
                              )}
                              {kind !== 'character' && world && v.signedUrl && !running.has(v.id) && (a.prompt || a.description || '').trim() && (
                                <CharacterViewsButton locale={lang} action="world" input={{ ...world, assetId: a.id, viewId: v.id }} labels={{ ...genLabels, quote: t.regen, max: t.regenMax }} />
                              )}
                              {v.signedUrl && !running.has(v.id) && <form action={clearView.bind(null, v.id)}><SubmitButton className="btn ghost" style={{ fontSize: '.85rem', width: '100%' }}>{t.clearView}</SubmitButton></form>}
                              <UploadDrop compact target={{ assetViewId: v.id }} labels={labels} />
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
          <aside className="sidepanel">
            <form className="panel sp" action={addAsset} style={{ display: 'grid', gap: 14 }}>
              <h3>{t.newTitle}</h3>
              <div className="field"><label htmlFor="kind">{t.kind}</label><select className="input" id="kind" name="kind" defaultValue="character"><option value="character">{t.kCharacter}</option><option value="location">{t.kLocation}</option><option value="prop">{t.kProp}</option></select></div>
              <div className="field"><label htmlFor="name">{t.name}</label><input className="input" id="name" name="name" required maxLength={200} /></div>
              <div className="field"><label htmlFor="description">{t.description}</label><textarea className="input" id="description" name="description" maxLength={20000}></textarea><span className="note">{t.descHint}</span></div>
              <SubmitButton className="btn primary">{t.create}</SubmitButton>
            </form>
          </aside>
        </div>
      </div>
    </section>
  )
}
