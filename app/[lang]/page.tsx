import { getDictionary, getLocale } from './dictionaries'
import Link from 'next/link'
import { listShots, formatSeconds } from '@/lib/shots'
import { listProjects, getProjectId } from '@/lib/projects'
import { listJobs } from '@/lib/production'
import { AutoRefresh } from '@/components/AutoRefresh'
import { CharacterViewsButton } from '@/components/CharacterViewsButton'
import { Progress } from '@/components/Progress'
import { catalog, pick, modelLabel } from '@/lib/catalog'

export const instant = false

export default async function BoardPage() {
  const [shots, projects, projectId, jobs, imageModels] = await Promise.all([listShots(), listProjects(), getProjectId(), listJobs(), catalog('image')])
  const model = imageModels.find((m) => m.id.includes('seedream-5-5')) ?? imageModels[0]
  const running = new Set(jobs.filter((j) => j.shot_id && !['complete', 'failed', 'needs_juan', 'quoted', 'cancelled'].includes(j.status)).map((j) => j.shot_id as string))
  const project = projects.find((p) => p.id === projectId)
  const totalDuration = shots.reduce((sum, shot) => sum + shot.dur, 0)
  const waiting = shots.filter((s) => s.stillStatus === 'pruefung')
  // The next thing to do: decide on a waiting still first, otherwise the first shot that has no approved still.
  const todo = waiting[0] ?? shots.find((s) => s.stillStatus !== 'frei')
  const missing = shots.filter((s) => s.stillStatus !== 'frei' && !running.has(s.id))
  const needYou = shots.filter((s) => (s.stillStatus === 'korrigieren' || s.stillStatus === 'pruefung') && !running.has(s.id))
  const done = shots.filter((s) => s.stillStatus === 'frei').length
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.board
  const n = String(shots.length)
  const stillOrder = ['frei', 'pruefung', 'korrigieren', 'prompt', 'offen'] as const
  const clipOrder = ['frei', 'pruefung', 'prompt', 'offen'] as const
  const acts = [...new Set(shots.map((s) => s.act))]
  const current = 7

  return (
    <section className="screen" id="board">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_board.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_board.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="head">
          <div>
            <h1>{project?.title ?? ''}</h1>
            <div className="sub">
              <span><b>{n}</b> {t.shots}</span>
              <span><b>{formatSeconds(totalDuration, lang)}</b> {t.totalLength}</span>
              <span>{t.language}</span>
              <span>{t.setting}</span>
            </div>
          </div>
          <div className="panel next">
            <h3>{t.next}</h3>
            <p>{!todo ? t.nextAllDone : running.has(todo.id) ? t.nextRunning.replace('{n}', String(todo.no)) : waiting.length > 0 ? t.nextCheck.replace('{n}', String(waiting.length)) : todo.stillStatus === 'korrigieren' ? t.nextFix.replace('{n}', String(todo.no)) : t.nextMake.replace('{n}', String(todo.no))}</p>
            {shots.length === 0
              ? <div className="row"><Link className="btn primary" href={`/${lang}/write`}>{dict.nav.write}</Link></div>
              : todo ? <div className="row"><Link className="btn primary" href={`/${lang}/shots/${todo.no}`}>{t.openShot.replace('{n}', String(todo.no))}</Link></div>
              : <div className="row"><Link className="btn primary" href={`/${lang}/video`}>{dict.nav.video}</Link></div>}
          </div>
        </div>

        <ol className="flow" aria-label={t.workflow}>
          {dict.steps.map((name, i) => (
            <li key={name} className={i < current ? 'done' : i === current ? 'now' : undefined}>
              <span className="d">{i < current ? '✓' : i === current ? '●' : i + 1}</span>{name}
            </li>
          ))}
        </ol>

        <div className="panel block" id="auto" style={{ marginBottom: 20 }}>
          <div className="top2"><h2>{t.autoTitle}</h2><span className={`chip s-${done === shots.length ? 'frei' : 'offen'}`}>{t.autoDone.replace('{d}', String(done)).replace('{n}', n)}</span></div>
          <p className="note">{t.autoLead}</p>
          {running.size > 0 && <Progress title={t.autoRunTitle.replace('{n}', String(running.size))} text={t.autoRunText} />}
          {running.size === 0 && model && missing.length > 0 && (
            <CharacterViewsButton primary locale={lang} action="allShots"
              input={{ projectId, model: model.id, resolution: pick(model.resolutions, ['2k', '1k']), aspectRatio: pick(model.aspectRatios, ['16:9']), maxRefs: model.maxRefs }}
              labels={{ quote: t.autoStart.replace('{n}', String(missing.length)), quoting: dict.gen.quoting, max: t.autoMax.replace('{m}', modelLabel(model.name)), confirm: dict.gen.confirm, cancel: dict.gen.cancel, started: dict.gen.started, error: dict.gen.error, unknown: t.autoUnknown.replace('{m}', modelLabel(model.name)), skipped: t.autoSkipped, none: t.autoNone }} />
          )}
          {!model && <p className="note">{dict.gen.needCatalog}</p>}
          {needYou.length > 0 && running.size === 0 && (
            <div>
              <div className="note" style={{ marginBottom: 8 }}>{t.autoNeed.replace('{n}', String(needYou.length))}</div>
              <div className="row">{needYou.map((s) => <Link key={s.no} className="btn ghost" href={`/${lang}/shots/${s.no}`}>Shot {s.no}</Link>)}</div>
            </div>
          )}
          {done === shots.length && shots.length > 0 && <div className="row"><Link className="btn primary" href={`/${lang}/video`}>{t.autoToVideo}</Link></div>}
        </div>

        <div className="panel strip">
          <h3>{t.allShots.replace('{n}', n)}</h3>
          <div className="rowlab">{t.stills}</div>
          <div className="cells2" role="img" aria-label={t.statusStills.replace('{n}', n)}>
            {shots.map((s) => <div key={s.no} className={`cell ${s.stillStatus}`} title={`Shot ${s.no}: ${dict.still[s.stillStatus]}`}></div>)}
          </div>
          <div className="legend" style={{ marginBottom: 18 }}>
            {stillOrder.map((k) => (
              <span key={k}><span className={`chip s-${k}`} style={{ padding: '2px 9px 2px 8px' }}>{dict.still[k]}</span><b>{shots.filter((s) => s.stillStatus === k).length}</b></span>
            ))}
          </div>
          <div className="rowlab">{t.clips}</div>
          <div className="cells2" role="img" aria-label={t.statusClips.replace('{n}', n)}>
            {shots.map((s) => <div key={s.no} className={`cell ${s.clipStatus}`} title={`Shot ${s.no}: ${dict.clip[s.clipStatus]}`}></div>)}
          </div>
          <div className="legend">
            {clipOrder.map((k) => (
              <span key={k}><span className={`chip s-${k}`} style={{ padding: '2px 9px 2px 8px' }}>{dict.clip[k]}</span><b>{shots.filter((s) => s.clipStatus === k).length}</b></span>
            ))}
          </div>
        </div>

        {running.size > 0 && <AutoRefresh seconds={8} />}
        <p className="note" style={{ margin: '28px 0 0' }}>{t.cardsHint}</p>
        {acts.map((act) => {
          const list = shots.filter((s) => s.act === act)
          return (
            <div className="act" key={act}>
              <h3>{list[0].actName}<small>{list[0].actSub}</small></h3>
                <div className="shots">
                  {list.map((s) => (
                    <article className="panel shot" key={s.no}>
                      <Link className="cover" href={`/${lang}/shots/${s.no}`} aria-label={dict.shot.open.replace('{n}', String(s.no))}></Link>
                      {s.thumbnailUrl ? (
                        <div className="pic"><img src={s.thumbnailUrl} alt="" /><span className="n">{s.no}</span></div>
                      ) : (
                        <div className="pic empty">
                        <span>{running.has(s.id) ? t.cardRunning : t.noStill}</span>
                        <span className="n" style={{ position: 'absolute', left: 10, top: 10, background: 'var(--bg)', color: 'var(--ink)', padding: '0 9px', minWidth: 34, height: 34, borderRadius: 9, display: 'grid', placeItems: 'center', font: '700 .98rem var(--display)' }}>{s.no}</span>
                      </div>
                      )}
                      <div className="body">
                        <p className="desc">{s.desc}</p>
                        <div className="meta"><span>{s.size} · {formatSeconds(s.dur, lang)}</span><span className={`chip s-${s.stillStatus}`}>{t.chipImage}: {dict.still[s.stillStatus]}</span></div>
                        <div className="clipline"><span className={`chip s-${s.clipStatus}`}>{t.chipClip}: {dict.clip[s.clipStatus]}</span>{s.needs_recheck && s.thumbnailUrl && <span className="chip s-korrigieren">{t.recheck}</span>}</div>
                      </div>
                    </article>
                  ))}
                </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
