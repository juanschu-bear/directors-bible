import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { listClips, listMusic, listTakes, materialSummary, studioOptions } from '@/lib/variants'
import { listProjects } from '@/lib/projects'
import { GalleryUpload } from '@/components/GalleryUpload'
import { SubmitButton } from '@/components/SubmitButton'
import { VoiceStudio } from '@/components/VoiceStudio'
import { newProject, pickProject, readClip, readUnread, removeClip, removeMusic, removeTake, rename } from './actions'
import { readingsOf } from '@/lib/moments/data'
import { ClipMomentLine } from '@/components/MomentPage'
import { AutoRefresh } from '@/components/AutoRefresh'

export const instant = false
// Speaking a long text takes a while.
export const maxDuration = 120

export default async function MaterialPage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.material
  const g = dict.gallery
  // Until the migration has run, the page says so instead of failing.
  const data = await Promise.all([materialSummary(), listClips(), listMusic(), listTakes(), listProjects()]).catch(() => null)
  if (!data) return <section className="screen" id="material"><div className="wrap"><div className="head" style={{ marginTop: 40 }}><div><h1>{t.title}</h1><p className="lead">{t.setup}</p></div></div></div></section>
  const [summary, clips, music, takes, projects] = data
  const studio = await studioOptions()
  const readings = await readingsOf(summary.projectId)
  const unread = clips.filter((c) => !readings.has(c.id)).length
  const reading = [...readings.values()].some((r) => r.status === 'queued' || r.status === 'reading')
  const m = dict.moments
  const up = { busy: g.upBusy, done: g.upDone, error: g.upErr, tooBig: g.tooBig, progress: g.upProgress }
  const clock = (s: number | null) => (s === null ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`)
  const folders = [...new Set([...clips.map((c) => c.folder), ...takes.map((x) => x.folder)].filter(Boolean))].sort((a, b) => a.localeCompare(b, lang, { numeric: true }))
  const groups = [...folders, ''].map((name) => ({ name, clips: clips.filter((c) => c.folder === name), takes: takes.filter((x) => x.folder === name) })).filter((f) => f.clips.length + f.takes.length > 0)

  return (
    <section className="screen" id="material">
      <div className="wrap">
        <div className="head hero h-material" style={{ marginTop: 40 }}>
          <div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div>
          <div className="panel next mt-project tint c-brass">
            <h3>{t.projectTitle}</h3>
            <form action={pickProject} className="mt-row">
              <label className="sr-only" htmlFor="mt-project">{t.projectTitle}</label>
              <select id="mt-project" name="project" defaultValue={summary.projectId} key={summary.projectId}>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
              <SubmitButton>{t.projectSwitch}</SubmitButton>
            </form>
            <form action={newProject} className="mt-row">
              <label className="sr-only" htmlFor="mt-new">{t.projectNew}</label>
              <input id="mt-new" name="title" required maxLength={200} placeholder={t.projectNew} />
              <SubmitButton>{t.projectCreate}</SubmitButton>
            </form>
            <p>{t.projectNote}</p>
          </div>
        </div>

        <div className="gl-pool">
          <div className="gl-tile tint k-pic"><strong>{clips.length}</strong><span>{t.nClips}</span></div>
          <div className="gl-tile tint k-voice"><strong>{takes.length}</strong><span>{t.nTakes}</span></div>
          <div className="gl-tile tint k-music"><strong>{music.length}</strong><span>{t.nMusic}</span></div>
          <div className="gl-tile tint k-made"><strong>{summary.clips - clips.length + summary.voices + summary.narration}</strong><span>{t.nMade}</span></div>
        </div>

        <div className="sectitle tint k-pic"><h2>{t.clips}</h2><p>{t.clipsNote.replace('{x}', summary.project)}</p></div>
        <GalleryUpload kind="clip" projectId={summary.projectId} primary={clips.length === 0} folders={folders} labels={{ ...up, choose: g.upClips, drop: t.drop, dropNow: g.dropNow, folder: t.folder, folderHint: t.folderHint }} />
        {(unread > 0 || clips.length > 0) && (
          <div className="mm-readall">
            {unread > 0 && <form action={readUnread.bind(null, summary.projectId, lang)}><SubmitButton className="btn ghost">{m.findAll.replace('{n}', String(unread))}</SubmitButton></form>}
            {clips.length > unread && <Link className="btn primary" href={`/${lang}/material/series`}>{dict.series.title}</Link>}
            {unread > 0 && <p className="note">{m.findNote}</p>}
          </div>
        )}
        {reading && <AutoRefresh seconds={10} />}

        {groups.map((f) => (
          <details className="gl-clips mt-folder" key={f.name || '-'} open>
            <summary><b>{f.name || t.loose}</b><span className="mt-n"><i className="k-pic">{t.folderClips.replace('{n}', String(f.clips.length))}</i><i className="k-voice">{t.folderTakes.replace('{n}', String(f.takes.length))}</i></span></summary>
            <form action={rename.bind(null, summary.projectId, f.name)} className="mt-row mt-rename">
              <label className="sr-only" htmlFor={`rn-${f.name}`}>{t.renameLabel}</label>
              <input id={`rn-${f.name}`} name="name" defaultValue={f.name} maxLength={80} placeholder={t.folderHint} />
              <SubmitButton>{f.name ? t.renameGo : t.sortGo}</SubmitButton>
            </form>
            {f.clips.length > 0 && (
              <ul className="mt-clips k-pic">
                {f.clips.map((c) => (
                  <li key={c.id}>
                    <Link className="gl-clip" href={`/${lang}/material/${c.id}`} style={{ aspectRatio: `${c.width} / ${c.height}` }} aria-label={`${c.name}: ${m.open}`}>
                      {c.thumbUrl && <img src={c.thumbUrl} alt="" loading="lazy" />}
                      <span className="gl-dur">{clock(c.duration)}</span>
                    </Link>
                    <b title={c.name}>{c.name}</b>
                    <ClipMomentLine lang={lang} t={m} clip={{ id: c.id, duration: c.duration }} reading={readings.get(c.id) ?? null} read={readClip.bind(null, c.id, lang)} />
                    <form action={removeClip.bind(null, c.id)}><SubmitButton className="gl-link">{g.remove}</SubmitButton></form>
                  </li>
                ))}
              </ul>
            )}
            {f.takes.length > 0 && (
              <ul className="mt-takes k-voice">
                {f.takes.map((x) => (
                  <li key={x.id}>
                    <div><b>{x.voice}</b><p>{x.text}</p></div>
                    {x.url && <audio src={x.url} controls preload="none" />}
                    <form action={removeTake.bind(null, x.id)}><SubmitButton className="gl-link">{g.remove}</SubmitButton></form>
                  </li>
                ))}
              </ul>
            )}
          </details>
        ))}

        <div className="sectitle tint k-voice" id="studio"><h2>{t.studio}</h2><p>{t.studioNote}</p></div>
        {'error' in studio ? (
          <div className="panel next tint k-voice" style={{ maxWidth: 'none' }}><p>{studio.error === 'elevenlabs_not_connected' ? t.studioConnect : t.studioError}</p><div className="row"><Link className="btn primary" href={`/${lang}/video`}>{t.studioToVoices}</Link></div></div>
        ) : <VoiceStudio projectId={summary.projectId} voices={studio.voices} models={studio.models} folders={folders} t={t.vs} />}

        <div className="sectitle tint k-music"><h2>{t.music}</h2><GalleryUpload kind="music" projectId={summary.projectId} primary={music.length === 0} labels={{ ...up, choose: g.upMusic }} /></div>
        {music.length === 0 ? <p className="note">{t.musicNone}</p> : (
          <ul className="gl-tracks tint k-music">
            {music.map((m) => (
              <li key={m.id}>
                <span className="gl-track"><b>{m.name}</b>{m.duration !== null && <span>{clock(m.duration)}</span>}</span>
                {m.url && <audio src={m.url} controls preload="none" />}
                <form action={removeMusic.bind(null, m.id)}><SubmitButton className="gl-link">{g.remove}</SubmitButton></form>
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={{ marginTop: 34 }}><Link className="btn primary" href={`/${lang}/material/series`}>{dict.series.title}</Link><Link className="btn ghost" href={`/${lang}/gallery#order`}>{t.toOrder}</Link></div>
      </div>
    </section>
  )
}
