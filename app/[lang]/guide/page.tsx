import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'

export default async function GuidePage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.guide
  const role: Record<string, [string, string]> = { platform: ['r-claude', t.sPlatform], you: ['r-du', t.sYou], buzzy: ['r-buzzy', t.sBuzzy] }

  return (
    <section className="screen" id="guide">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_guide.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_guide.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="head"><div><h1>{t.title}</h1></div></div>
        <p className="punch">{t.punch}</p>
        <div className="explain"><p>{t.p1}</p><p>{t.p2}</p></div>
        <div className="roles">
          <span className="role r-claude">{t.rClaude}</span><span className="role r-du">{t.rYou}</span><span className="role r-buzzy">{t.rBuzzy}</span>
        </div>
        <div className="stages">
          {t.stages.map((s) => (
            <article className="panel st" key={s.no}>
              <span className="no">{s.no}</span>
              <div>
                <h3>{s.title} <span className={`chip s-${s.live ? 'frei' : 'offen'}`} style={{ marginLeft: 8 }}>{s.live ? t.live : t.soon}</span></h3>
                <p>{s.text}</p>
              </div>
              <div className="who">
                {s.who.map((w) => <span key={w} className={`role ${role[w][0]}`}>{role[w][1]}</span>)}
                {s.live && s.href !== null && <Link className="btn ghost" href={`/${lang}/${s.href}`}>{t.open}</Link>}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
