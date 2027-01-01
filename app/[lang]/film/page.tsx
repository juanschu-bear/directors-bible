import { SubmitButton } from '@/components/SubmitButton'
import { getDictionary, getLocale } from '../dictionaries'
import Link from 'next/link'
import { listShots, formatSeconds } from '@/lib/shots'
import { listProjects, getProjectId } from '@/lib/projects'
import { listJobs } from '@/lib/production'
import { AutoRefresh } from '@/components/AutoRefresh'
import { recheckAll } from '../board-actions'
import { CharacterViewsButton } from '@/components/CharacterViewsButton'
import { catalog, pick, modelLabel } from '@/lib/catalog'

export const instant = false

export default async function BoardPage() {
  const [shots, projects, projectId, jobs, imageModels] = await Promise.all([listShots(), listProjects(), getProjectId(), listJobs(), catalog('image')])
  const project = projects.find((p) => p.id === projectId)
  const ratio = project?.aspect_ratio ?? "16:9"
  const compatible = imageModels.filter(m=>m.aspectRatios.includes(ratio))
  const model = compatible.find((m) => m.id.includes('seedream-5-5')) ?? compatible[0]
  const running = new Set(jobs.filter((j) => j.shot_id && !['complete', 'failed', 'needs_juan', 'quoted', 'cancelled'].includes(j.status)).map((j) => j.shot_id as string))
  const totalDuration = shots.reduce((sum, shot) => sum + shot.dur, 0)
  const waiting = shots.filter((s) => s.stillStatus === 'pruefung')
  const missing = shots.filter((s) => s.stillStatus !== 'frei' && !running.has(s.id))
  const needYou = shots.filter((s) => (s.stillStatus === 'korrigieren' || s.stillStatus === 'pruefung') && !running.has(s.id))
  const done = shots.filter((s) => s.stillStatus === 'frei').length
  const glow = shots.find((s) => s.thumbnailUrl)?.thumbnailUrl ?? null
  const clipsDone = shots.filter((s) => s.clipStatus === 'frei').length
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.board
  const n = String(shots.length)
  const acts = [...new Set(shots.map((s) => s.act))]

  return (
    <section className="screen vr bd" id="board">
      {running.size > 0 && <AutoRefresh seconds={8} />}
      {glow && <div className="vr-spill" style={{ backgroundImage: `url(${glow})` }}></div>}

      <div className="bd-head">
        <div>
          <h1>{project?.title ?? ''}</h1>
          <p>{n} {t.shots} · {formatSeconds(totalDuration, lang)} · {t.setting}</p>
        </div>
        <ul className="bd-count">
          <li><b>{done}</b><span>{t.countImages.replace('{n}', n)}</span></li>
          <li><b>{clipsDone}</b><span>{t.countClips.replace('{n}', n)}</span></li>
        </ul>
      </div>

      {shots.length > 0 && (
        <div className="bd-line" role="img" aria-label={t.statusStills.replace('{n}', n)}>
          {shots.map((s) => <Link key={s.no} href={`/${lang}/shots/${s.no}`} className={`seg ${running.has(s.id) ? 'run' : s.stillStatus}`} style={{ flexGrow: s.dur }} title={`Shot ${s.no}: ${dict.still[s.stillStatus]}`}></Link>)}
        </div>
      )}
      {shots.length > 0 && <p className="bd-linekey"><span><i className="seg frei"></i>{dict.still.frei}</span><span><i className="seg pruefung"></i>{dict.still.pruefung}</span><span><i className="seg korrigieren"></i>{dict.still.korrigieren}</span><span><i className="seg run"></i>{t.keyRunning}</span><span><i className="seg offen"></i>{dict.still.offen}</span><span className="hint">{t.lineHint}</span></p>}

      <div className="vr-console bd-console">
        <div className="vr-glass">
          {shots.length === 0 ? (
            <><div><h2>{t.emptyTitle}</h2><p>{t.emptyText}</p></div><div className="vr-acts"><Link className="btn primary" href={`/${lang}/write`}>{dict.nav.write}</Link></div></>
          ) : running.size > 0 ? (
            <div><h2>{t.autoRunTitle.replace('{n}', String(running.size))}</h2><p>{t.autoRunText}</p></div>
          ) : done === shots.length ? (
            <><div><h2>{t.nextAllDone}</h2><p>{t.autoDone.replace('{d}', String(done)).replace('{n}', n)}</p></div><div className="vr-acts"><Link className="btn primary" href={`/${lang}/video`}>{t.autoToVideo}</Link></div></>
          ) : (
            <>
              <div><h2>{t.autoTitle}</h2><p>{t.autoShort}</p></div>
              <div className="vr-acts">
                {model ? (
                  <CharacterViewsButton primary locale={lang} action="allShots"
                    input={{ projectId, model: model.id, resolution: pick(model.resolutions, ['2k', '1k']), aspectRatio: ratio, maxRefs: model.maxRefs }}
                    labels={{ quote: t.autoStart.replace('{n}', String(missing.length)), quoting: dict.gen.quoting, max: t.autoMax.replace('{m}', modelLabel(model.name)), confirm: dict.gen.confirm, cancel: dict.gen.cancel, started: dict.gen.started, error: dict.gen.error, unknown: t.autoUnknown.replace('{m}', modelLabel(model.name)), skipped: t.autoSkipped, none: t.autoNone }} />
                ) : <p className="note">{dict.gen.needCatalog}</p>}
              </div>
            </>
          )}
        </div>
        {shots.some((s) => s.thumbnailUrl) && running.size === 0 && (
          <form action={recheckAll} className="bd-need"><span>{t.recheckLead}</span><SubmitButton className="btn ghost">{t.recheckAll}</SubmitButton></form>
        )}
        {needYou.length > 0 && running.size === 0 && (
          <div className="bd-need">
            <span>{t.autoNeed.replace('{n}', String(needYou.length))}</span>
            {needYou.map((s) => <Link key={s.no} className="btn ghost" href={`/${lang}/shots/${s.no}`}>Shot {s.no}</Link>)}
          </div>
        )}
      </div>

      {acts.map((act) => {
        const list = shots.filter((s) => s.act === act)
        return (
          <div className="bd-act" key={act}>
            <h2>{list[0].actName}<small>{list[0].actSub}</small></h2>
            <div className="bd-reel">
              {list.map((s) => (
                <Link className={`bd-frame${running.has(s.id) ? ' run' : ''}`} key={s.no} href={`/${lang}/shots/${s.no}`} aria-label={dict.shot.open.replace('{n}', String(s.no))}>
                  <span className="pic">
                    {s.thumbnailUrl ? <img src={s.thumbnailUrl} alt="" loading="lazy" /> : <em>{running.has(s.id) ? t.cardRunning : t.noStill}</em>}
                    <b>{s.no}</b>
                    {running.has(s.id) && <i className="vr-scan"></i>}
                  </span>
                  <span className="txt">{s.desc}</span>
                  <span className="meta"><span className={`dot ${running.has(s.id) ? 'run' : s.stillStatus}`}></span>{running.has(s.id) ? t.keyRunning : dict.still[s.stillStatus]}{s.clipStatus === 'frei' && ` · ${t.clipDone}`}<span className="dur">{formatSeconds(s.dur, lang)}</span></span>
                </Link>
              ))}
            </div>
          </div>
        )
      })}
    </section>
  )
}
