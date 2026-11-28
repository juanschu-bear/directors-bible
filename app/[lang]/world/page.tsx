import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import world from '@/data/world.json'

// Seed content from the approved references. Replaced by the database in M1 backend.
export default async function WorldPage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.world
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

        <h2>{t.places}</h2>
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

        <div className="sectitle"><h2>{t.chars}</h2><p>{t.charsLead}</p></div>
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

        <div className="sectitle"><h2>{t.props}</h2></div>
        <div className="assets">
          {world.props.map((a) => (
            <article className="panel asset" key={a.img}>
              <img src={`/img/world/${a.img}`} alt="" />
              <div className="b"><h3>{a.name[lang]}</h3>{used(a.shots)}<span className="chip s-frei">{dict.still.frei}</span></div>
            </article>
          ))}
        </div>
        <p className="hero-note">{t.preview}</p>
      </div>
    </section>
  )
}
