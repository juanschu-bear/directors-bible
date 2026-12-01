import { getDictionary } from '../dictionaries'
import { listClips, listMusic, listVariants, materialSummary } from '@/lib/variants'
import { GalleryBoard } from '@/components/GalleryBoard'
import { VariantOrder } from '@/components/VariantOrder'
import { GalleryUpload } from '@/components/GalleryUpload'
import { SubmitButton } from '@/components/SubmitButton'
import { removeClip, removeMusic } from './actions'

export const instant = false

export default async function GalleryPage() {
  const dict = await getDictionary()
  const t = dict.gallery
  // Until the 2 tables exist, the page says so instead of failing.
  const data = await Promise.all([listVariants(), listMusic(), materialSummary(), listClips()]).catch(() => null)
  if (!data) {
    return (
      <section className="screen" id="gallery"><div className="wrap">
        <div className="head" style={{ marginTop: 40 }}><div><h1>{t.title}</h1><p className="lead">{t.setup}</p></div></div>
      </div></section>
    )
  }
  const [variants, music, summary, clips] = data
  const fresh = variants.filter((v) => v.status === 'new')
  const fixes = variants.filter((v) => v.status === 'fix').length
  const next = fresh.length > 0 ? t.nextNew.replace('{n}', String(fresh.length)) : fixes > 0 ? t.nextFix.replace('{n}', String(fixes)) : variants.length === 0 ? t.nextNone : t.nextAll
  const step = variants.length === 0 ? (summary.clips === 0 ? 1 : 2) : 3
  const steps = [[t.s1, t.s1p], [t.s2, t.s2p], [t.s3, t.s3p]]
  const up = { busy: t.upBusy, done: t.upDone, error: t.upErr, tooBig: t.tooBig, progress: t.upProgress }
  const clock = (s: number | null) => (s === null ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`)
  const knownHooks = [...new Set(variants.map((v) => v.hook).filter(Boolean))]

  return (
    <section className="screen" id="gallery">
      <div className="wrap">
        <div className="head" style={{ marginTop: 40 }}>
          <div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div>
          <div className="panel next">
            <h3>{t.nextTitle}</h3>
            <p>{next}</p>
            <div className="row">
              {fresh.length > 0 ? <a className="btn primary" href={`#v-${fresh[0].id}`}>{t.toNew}</a> : <a className="btn primary" href="#order">{t.toOrder}</a>}
            </div>
          </div>
        </div>

        <ol className="gl-steps">
          {steps.map(([title, text], i) => (
            <li key={title} className={`gl-step${step === i + 1 ? ' now' : ''}`} aria-current={step === i + 1 ? 'step' : undefined}>
              <span className="nr-no">{i + 1}</span><h3>{title}</h3><p>{text}</p>
            </li>
          ))}
        </ol>

        <div className="sectitle"><h2>{t.material}</h2><p>{t.project.replace('{x}', summary.project)}</p></div>
        <div className="gl-pool">
          <div className={`gl-tile${summary.clips === 0 ? ' miss' : ''}`}>
            <strong>{summary.clips}</strong><span>{t.mClips}</span>
          </div>
          <div className="gl-tile"><strong>{summary.voices}</strong><span>{t.mVoices}</span></div>
          <div className="gl-tile"><strong>{summary.narration}</strong><span>{t.mNarration}</span></div>
          <div className={`gl-tile${music.length === 0 ? ' miss' : ''}`}>
            <strong>{music.length}</strong><span>{t.mMusic}</span>
            <GalleryUpload kind="music" projectId={summary.projectId} primary={music.length === 0} labels={{ ...up, choose: t.upMusic }} />
          </div>
        </div>
        <GalleryUpload kind="clip" projectId={summary.projectId} primary={summary.clips === 0} labels={{ ...up, choose: t.upClips, drop: t.dropClips.replace('{x}', summary.project), dropNow: t.dropNow }} />
        {clips.length > 0 && (
          <details className="gl-clips" open={clips.length <= 12}>
            <summary>{t.ownClips.replace('{n}', String(clips.length))}</summary>
            <ul>
              {clips.map((c) => (
                <li key={c.id}>
                  <span className="gl-clip" style={{ aspectRatio: `${c.width} / ${c.height}` }}>
                    {c.thumbUrl && <img src={c.thumbUrl} alt="" loading="lazy" />}
                    <span className="gl-dur">{clock(c.duration)}</span>
                  </span>
                  <b title={c.name}>{c.name}</b>
                  <form action={removeClip.bind(null, c.id)}><SubmitButton className="gl-link">{t.remove}</SubmitButton></form>
                </li>
              ))}
            </ul>
          </details>
        )}
        {music.length > 0 && (
          <ul className="gl-tracks">
            {music.map((m) => (
              <li key={m.id}>
                <span className="gl-track"><b>{m.name}</b>{m.duration !== null && <span>{clock(m.duration)}</span>}</span>
                {m.url && <audio src={m.url} controls preload="none" />}
                <form action={removeMusic.bind(null, m.id)}><SubmitButton className="gl-link">{t.remove}</SubmitButton></form>
              </li>
            ))}
          </ul>
        )}

        <div className="sectitle" id="order"><h2>{t.order}</h2><p>{t.orderNote}</p></div>
        <VariantOrder project={summary.project} projectId={summary.projectId} knownHooks={knownHooks} music={music.map((m) => ({ id: m.id, name: m.name }))} t={t} />

        <div className="sectitle">
          <h2>{t.gallery}</h2>
          <GalleryUpload kind="video" projectId={summary.projectId} labels={{ ...up, choose: t.upVideo }} />
        </div>
        <GalleryBoard variants={variants} t={t} />
      </div>
    </section>
  )
}
