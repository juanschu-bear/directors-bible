import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import world from '@/data/world.json'
import { listAssets } from '@/lib/assets'
import { UploadDrop } from '@/components/UploadDrop'
import { addAsset } from './actions'

export const instant = false

// Seed content from the approved references. Replaced by the database in M1 backend.
export default async function WorldPage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.world
  const assets = await listAssets()
  const ts = dict.shot
  const labels = { title: t.viewUpload, sub: '', choose: ts.choose, uploading: ts.uploading, error: ts.uploadError, tooBig: ts.tooBig }
  const viewName: Record<string, string> = { front: t.front, side: t.side, back: t.back, 'full body': t.full, 'face close-up': t.face, main: t.image }
  const order = ['front', 'side', 'back', 'full body', 'face close-up', 'main']
  const kinds = [['character', t.chars], ['location', t.places], ['prop', t.props]] as const
  const shotLinks = (nos: number[]) => nos.map((n, i) => (
    <span key={n}>{i > 0 && ', '}<Link href={`/${lang}/shots/${n}`}>{n}</Link></span>
  ))
  const used = (nos: number[]) => {
    const [a, b] = t.usedIn.split('{x}')
    return <p className="note">{a}{shotLinks(nos)}{b}</p>
  }
  const viewKeys = ['front', 'side', 'back', 'full', 'face'] as const
  const heroViews = world.hero.views as Record<(typeof viewKeys)[number], string | null>
  const have = viewKeys.filter((k) => heroViews[k]).length

  return (
    <section className="screen" id="welt">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_world.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_world.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>

        <div className="sectitle" style={{ marginTop: 0 }}><h2>{t.library}</h2><p>{t.libraryLead}</p></div>
        <div className="shotgrid" style={{ marginBottom: 48 }}>
          <div className="stack">
            {assets.length === 0 && <p className="note">{t.empty}</p>}
            {kinds.map(([kind, title]) => {
              const list = assets.filter((a) => a.kind === kind)
              if (list.length === 0) return null
              return (
                <div key={kind} style={{ display: 'grid', gap: 18 }}>
                  <h3>{title}</h3>
                  {list.map((a) => {
                    const views = [...a.views].sort((x, y) => order.indexOf(x.view) - order.indexOf(y.view))
                    return (
                      <div className="panel sheet" key={a.id} style={{ marginBottom: 0 }}>
                        <div className="who">
                          <h3>{a.name}</h3>
                          {a.description && <p>{a.description}</p>}
                          <p className="note">{t.viewsOf.replace('{n}', String(views.filter((v) => v.signedUrl).length)).replace('5', String(views.length))}</p>
                        </div>
                        <div className="views" style={kind === 'character' ? undefined : { gridTemplateColumns: 'minmax(0,320px)' }}>
                          {views.map((v) => (
                            <div className="view" key={v.id}>
                              {v.signedUrl
                                ? <div className="f" style={kind === 'character' ? undefined : { aspectRatio: '16/9' }}><img src={v.signedUrl} alt="" /></div>
                                : <div className="f miss" style={kind === 'character' ? undefined : { aspectRatio: '16/9' }}>{viewName[v.view] ?? v.view} {t.missingView}</div>}
                              <b>{viewName[v.view] ?? v.view}</b>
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
              <button className="btn primary" type="submit">{t.create}</button>
            </form>
          </aside>
        </div>

        <div className="sectitle"><h2>{t.reference}</h2><p>{t.referenceLead}</p></div>
        <h3>{t.places}</h3>
        <div className="gal" style={{ marginTop: 18 }}>
          {world.places.map((p) => (
            <article className="panel place" key={p.img}>
              <img src={`/img/world/${p.img}`} alt="" />
              <div className="b"><h3>{p.name[lang]}</h3><div><span className="chip s-frei">{dict.still.frei}</span></div></div>
            </article>
          ))}
          {world.missing.map((p) => (
            <article className="panel place missing" key={p.name.de}>
              <div className="ph">{t.toCreate}</div>
              <div className="b"><h3>{p.name[lang]}</h3>{used(p.shots)}</div>
            </article>
          ))}
        </div>

        <h3 style={{ marginTop: 32, marginBottom: 18 }}>{t.chars}</h3>
        <div className="panel sheet">
          <div className="who">
            <h3>{world.hero.name[lang]}</h3>
            <p>{world.hero.desc[lang]}</p>
            <div><span className="chip s-pruefung">{dict.still.pruefung}</span></div>
            <p className="note">{t.viewsOf.replace('{n}', String(have))}</p>
          </div>
          <div className="views">
            {viewKeys.map((k) => (
              <div className="view" key={k}>
                {heroViews[k]
                  ? <div className="f"><img src={`/img/world/${heroViews[k]}`} alt="" /></div>
                  : <div className="f miss">{t[k]} {t.missingView}</div>}
                <b>{t[k]}</b><span className="st">{heroViews[k] ? t.have : t.toGenerate}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="chars">
          {world.chars.map((c) => (
            <article className="panel char" key={c.img}>
              <img src={`/img/world/${c.img}`} alt="" />
              <div className="b"><h3>{c.name[lang]}</h3><span className="note">{t.viewsOf.replace('{n}', String(c.views))}</span></div>
            </article>
          ))}
        </div>

        <h3 style={{ marginTop: 32, marginBottom: 18 }}>{t.props}</h3>
        <div className="assets">
          {world.props.map((a) => (
            <article className="panel asset" key={a.img}>
              <img src={`/img/world/${a.img}`} alt="" />
              <div className="b"><h3>{a.name[lang]}</h3>{used(a.shots)}<span className="chip s-frei">{dict.still.frei}</span></div>
            </article>
          ))}
        </div>
        
      </div>
    </section>
  )
}
