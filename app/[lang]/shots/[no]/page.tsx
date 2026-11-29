import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDictionary, getLocale } from '../../dictionaries'
import { getShot, listShots, formatSeconds } from '@/lib/shots'
import { imageModels as fallbackImage, videoModels as fallbackVideo } from '@/lib/models'
import { catalog, pick, modelLabel } from '@/lib/catalog'
import { listJobs } from '@/lib/production'
import { listRules } from '@/lib/rules'
import { Progress } from '@/components/Progress'
import { getProjectId } from '@/lib/projects'
import { GenerateButton } from '@/components/GenerateButton'
import { CopyButton } from '@/components/CopyButton'
import { UploadDrop } from '@/components/UploadDrop'
import { setStillStatus, saveNotes, recheck, useReferenceAsStill, removeTry } from './actions'
import { listShotReferences } from '@/lib/assets'
import { readCheckResults } from '@/lib/supervisor'
import { loc } from '@/lib/loc'
import { AutoRefresh } from '@/components/AutoRefresh'

export const instant = false

const fill = (s: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)

export default async function ShotPage({ params, searchParams }: PageProps<'/[lang]/shots/[no]'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.shot
  const { no } = await params
  const num = Number(no)
  if (!Number.isInteger(num) || num < 1) notFound()
  const [shot, shots, catImage, catClip, projectId, jobs, bibleRules] = await Promise.all([getShot(num), listShots(), catalog('image'), catalog('clip'), getProjectId(), listJobs(), listRules()])
  // Synced Buzzy catalog when available, otherwise the limits noted on 2026-11-28 (display only).
  const imageModels = catImage.length > 0 ? catImage.map((m) => ({ id: m.id, name: m.name, maxRefs: m.maxRefs, maxRes: m.resolutions.at(-1) ?? '', maxPrompt: m.maxPrompt })) : [...fallbackImage]
  const videoModels = catClip.length > 0 ? catClip.map((m) => ({ id: m.id, name: m.name, min: m.minDuration ?? 0, range: `${m.minDuration ?? ''}–${m.maxDuration ?? ''} s`, maxRes: m.resolutions.at(-1) ?? '' })) : [...fallbackVideo]
  if (!shot) notFound()
  const tries = shot.tries.filter((x) => x.kind === 'still')
  // A job for this shot that has not ended yet: the page shows progress instead of the start button.
  const job = jobs.find((j) => j.shot_id === shot.id && j.kind === 'image' && !['complete', 'failed', 'needs_juan', 'quoted', 'cancelled'].includes(j.status))
  // The shot plan can say that a reference image is the still itself.
  const noGen = /^no generation needed/i.test(shot.prompt.trim())
  const clips = shot.tries.filter((x) => x.kind === 'clip')
  const refRows = await listShotReferences(shot.id)
  const checkRuns = tries[0] ? await readCheckResults(tries[0].id) : []
  const checkRun = checkRuns[0]
  const checking = checkRun?.status === 'pending' || checkRun?.status === 'running'
  type Verdict = { verdict?: string; checks?: { ruleId: string; result: string; note: string }[]; promptFix?: string }
  const resLabel: Record<string, [string, string, string]> = { pass: ['pass', '✓', t.rPass], fail: ['fail', '✕', t.rFail], unclear: ['unclear', '?', t.rUnclear] }
  const ruleName = (id: string) => id === 'composition' ? t.ruleComposition : id === 'artifacts' ? t.ruleArtifacts : id === 'cuts' ? t.ruleCuts : bibleRules.find((r) => r.id === id)?.name ?? id
  const df = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' })
  const sp = await searchParams
  const im = imageModels.find((m) => m.id === sp.im) ?? imageModels[0]
  const vm = videoModels.find((m) => m.id === sp.vm) ?? videoModels[0]
  const base = `/${lang}/shots/${shot.no}`
  const href = (imId: string, vmId: string, hash: string) => `${base}?im=${imId}&vm=${vmId}#${hash}`
  const nf = new Intl.NumberFormat(lang)
  const n = shot.prompt.length
  const pct = Math.min(100, Math.round((n / im.maxPrompt) * 100))
  const refs = refRows.length > 0 ? refRows.map((r) => r.original_label) : shot.attach.split(',').map((x) => x.trim()).filter(Boolean)
  const refPct = Math.min(100, Math.round((refs.length / im.maxRefs) * 100))
  const short = shot.dur < vm.min
  const dur = formatSeconds(shot.dur, lang)
  const min = formatSeconds(vm.min, lang)

  return (
    <section className="screen" id="shot">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_shot.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_shot.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="crumbs">
          <Link href={`/${lang}`}>{dict.nav.board}</Link><span>/</span>
          <span>{fill(t.act, { n: shot.act })}, {shot.actSub}</span><span>/</span><span>Shot {shot.no}</span>
        </div>
        <div className="head">
          <div>
            <h1>Shot {shot.no}</h1>
            <div className="sub">
              <span><b>{shot.size}</b></span><span>{dur}</span><span>{shot.angle}</span>
              <span className={`chip s-${shot.stillStatus}`}>{dict.still[shot.stillStatus]}</span>
            </div>
          </div>
          <div className="pager">
            {shot.no > 1 && <Link className="btn ghost" href={`/${lang}/shots/${shot.no - 1}`}>Shot {shot.no - 1}</Link>}
            {shot.no < shots.length && <Link className="btn ghost" href={`/${lang}/shots/${shot.no + 1}`}>Shot {shot.no + 1}</Link>}
          </div>
        </div>

        <div className="shotgrid">
          <div className="stack">
            <article className="panel block" id="shot-bild">
              <div className="top2"><h2>{t.whatHappens}</h2></div>
              <p>{shot.desc}</p>
              <p className="note">{shot.action}</p>
              <dl className="facts">
                <div><dt>{t.purpose}</dt><dd>{shot.purpose}</dd></div>
                <div><dt>{t.camera}</dt><dd>{shot.move}</dd></div>
                <div><dt>{t.angle}</dt><dd>{shot.angle}</dd></div>
                <div><dt>{t.length}</dt><dd>{dur}</dd></div>
              </dl>
              {shot.vo && <div><div className="note">{t.voiceover}</div><p>{shot.vo}</p></div>}
              <details className="help"><summary>{t.help}</summary><p>{t.helpDesc}</p></details>
            </article>

            <article className="panel block" id="shot-prompt">
              <div className="top2"><h2>{t.imagePrompt}</h2><div className="actions"><CopyButton text={shot.prompt} label={t.copy} done={t.copied} /></div></div>
              <div className="promptbox">{shot.prompt}</div>
              <div className="countrow">
                <span>{fill(t.chars, { n: nf.format(n), max: nf.format(im.maxPrompt), model: modelLabel(im.name) })}</span>
                <div className="meter" role="img" aria-label={`${pct} %`}><i style={{ width: `${pct}%` }}></i></div>
              </div>
              <details className="pickbox">
                <summary><span className="lab">{t.imageModel}</span><b>{modelLabel(im.name)}</b>{im.id === imageModels[0].id && <span className="chip s-frei">{t.standard}</span>}<span className="chg">{t.changeModel}</span></summary>
                <h3>{t.imageModelsTitle}</h3>
                <p className="hint">{t.imageModelsHint}</p>
                <div className="picklist">
                  {imageModels.map((m) => (
                    <Link key={m.id} className={m.id === im.id ? 'on' : undefined} href={href(m.id, vm.id, 'shot-prompt')} scroll={false}>
                      <b>{modelLabel(m.name)}</b><span>{fill(t.imgModelDesc, { refs: m.maxRefs, res: m.maxRes, max: nf.format(m.maxPrompt) })}</span><span className="pick">{m.id === im.id ? t.chosen : t.choose1}</span>
                    </Link>
                  ))}
                </div>
              </details>
              <details className="help"><summary>{t.help}</summary><p>{t.helpPrompt}</p></details>
            </article>

            <article className="panel block" id="shot-bilder">
              <div className="top2"><h2>{t.attached}</h2>{refs.length > im.maxRefs && <span className="chip s-korrigieren">{t.tooMany}</span>}</div>
              {refs.length === 0 ? <p className="note">{t.noRefs}</p> : (
                <>
                  <div className="countrow">
                    <span>{fill(t.attachedCount, { n: refs.length, max: im.maxRefs, model: modelLabel(im.name) })}</span>
                    <div className="meter" role="img" aria-label={`${refs.length} / ${im.maxRefs}`}><i style={{ width: `${refPct}%` }}></i></div>
                    <span>{t.order}</span>
                  </div>
                  <div className="refs">
                    {refRows.length > 0 ? refRows.map((r, i) => (
                      <div className="ref" key={r.id} style={r.signedUrl ? undefined : { gridTemplateColumns: '34px minmax(0,1fr)' }}>
                        <span className="no">{i + 1}</span>
                        {r.signedUrl && <img src={r.signedUrl} alt="" />}
                        <div><h3>{r.asset_views?.assets ? loc(r.asset_views.assets.name_i18n, lang, r.asset_views.assets.name) : r.original_label}</h3><p>{r.original_label}{!r.signedUrl && ` · ${t.refMissing}`}</p></div>
                      </div>
                    )) : refs.map((r, i) => (
                      <div className="ref" key={r} style={{ gridTemplateColumns: '34px minmax(0,1fr)' }}><span className="no">{i + 1}</span><div><h3>{r}</h3></div></div>
                    ))}
                  </div>
                </>
              )}
            </article>

            <article className="panel block" id="shot-versuche">
              <div className="top2"><h2 style={{ display: 'flex', alignItems: 'center' }}><span className="stepno">1</span>{t.tries}</h2><span className={`chip s-${shot.stillStatus}`}>{dict.still[shot.stillStatus]}</span></div>
              {shot.needs_recheck && tries.length > 0 && <div className="lock"><span>{t.recheck}</span></div>}
              <p className="note">{t.stillLead}</p>
              {(job || checking) && <AutoRefresh seconds={6} />}
              {job ? <Progress title={t.runTitle} text={fill(t.runText, { a: Math.max(1, job.attempt), m: job.max_attempts })} />
                : noGen ? (() => {
                  const r = refRows.find((x) => x.asset_views?.image)
                  return (
                    <div className="lock" style={{ display: 'grid', gap: 10 }}>
                      <span>{fill(t.noGen, { x: refs[0] ?? '' })}</span>
                      {r?.asset_views && tries.length === 0 && <form action={useReferenceAsStill.bind(null, shot.id, r.asset_views.id)}><button className="btn primary" type="submit">{fill(t.noGenUse, { x: r.original_label })}</button></form>}
                    </div>
                  )
                })()
                : (() => {
                  const m = catImage.find((c) => c.id === im.id)
                  if (!m) return <p className="note">{dict.gen.needCatalog}</p>
                  const paths = refRows.flatMap((r) => (r.asset_views?.image ? [r.asset_views.image] : [])).slice(0, m.maxRefs)
                  return <GenerateButton locale={lang} attempts={3}
                    input={{ projectId, shotId: shot.id, model: m.id, prompt: shot.prompt, resolution: pick(m.resolutions, ['2k', '1k']), aspectRatio: pick(m.aspectRatios, ['16:9']), references: paths }}
                    labels={{ quote: tries.length > 0 ? t.genAgain : dict.gen.image, quoting: dict.gen.quoting, max: dict.gen.max, confirm: dict.gen.confirm, cancel: dict.gen.cancel, started: dict.gen.started, error: dict.gen.error, unknown: dict.production.priceUnknown, runTitle: t.runTitle, runText: fill(t.runText, { a: 1, m: 3 }) }} />
                })()}
              <details className="pickbox">
                <summary><span className="lab">{t.ownImage}</span><span className="chg">{t.open1}</span></summary>
                <div style={{ padding: 16 }}><UploadDrop target={{ shotId: shot.id }} labels={{ title: t.dropTitle, sub: t.dropSub, choose: t.choose, uploading: t.uploading, error: t.uploadError, tooBig: t.tooBig }} /></div>
              </details>
              {tries.length === 0 && <p className="note">{t.noTriesYet}</p>}
              {tries.map((x, i) => (
                <div className="att" key={x.id}>
                  {x.signedUrl ? <a href={x.signedUrl} target="_blank" rel="noreferrer"><img src={x.signedUrl} alt="" /></a> : <div className="ph"></div>}
                  <div>
                    <h3>{fill(t.try, { n: tries.length - i })}{i === 0 && <span className="note"> · {t.newest}</span>} {x.decision === 'approved' && <span className="chip s-frei">{dict.still.frei}</span>}</h3>
                    <p className="note">{df.format(new Date(x.created_at))} · {x.source === 'manual' ? t.srcManual : x.source}</p>
                    {i === 0 && (() => {
                      const v = (x.supervisor_result ?? checkRun?.result ?? null) as Verdict | null
                      return (
                        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                          <div className="note">{t.checkTitle}</div>
                          {checking ? <p className="note">{t.checkRunning}</p>
                            : checkRun?.status === 'failed' ? <p className="note" style={{ color: 'var(--coral)' }}>{fill(t.checkFailed, { x: checkRun.error ?? '' })}</p>
                            : !v ? <p className="note">{t.checkNone}</p>
                            : (
                              <>
                                <div><span className={`chip s-${v.verdict === 'pass' ? 'frei' : 'korrigieren'}`}>{v.verdict === 'pass' ? t.verdictPass : (v.checks ?? []).some((c) => c.result === 'fail') ? t.verdictFix : t.verdictUnclear}</span></div>
                                {(() => {
                                  const all = v.checks ?? []
                                  const row = (c: { ruleId: string; result: string; note: string }, k: number) => {
                                    const [cls, icon, label] = resLabel[c.result] ?? ['na', '–', c.result]
                                    return <div className={`ci ${cls}`} key={k}><span className="ic">{icon}</span><div><h3>{ruleName(c.ruleId)} · {label}</h3><p>{c.note === 'No assessment returned.' ? t.noAssessment : c.note}</p></div></div>
                                  }
                                  const failed = all.filter((c) => c.result === 'fail'), unclear = all.filter((c) => c.result === 'unclear'), passed = all.filter((c) => c.result === 'pass')
                                  return (
                                    <>
                                      <p className="note">{fill(t.checkSum, { p: passed.length, f: failed.length, u: unclear.length })}</p>
                                      {failed.length > 0 && <div className="attlist">{failed.map(row)}</div>}
                                      {unclear.length > 0 && <details className="pickbox"><summary><span className="lab">{fill(t.unclearTitle, { n: unclear.length })}</span><span className="chg">{t.open1}</span></summary><div className="attlist" style={{ padding: 16 }}>{unclear.map(row)}</div></details>}
                                      {passed.length > 0 && <details className="pickbox"><summary><span className="lab">{fill(t.passedTitle, { n: passed.length })}</span><span className="chg">{t.open1}</span></summary><div className="attlist" style={{ padding: 16 }}>{passed.map(row)}</div></details>}
                                    </>
                                  )
                                })()}
                                {v.promptFix && <div><div className="note">{t.promptFix}</div><div className="promptbox" style={{ marginTop: 6 }}>{v.promptFix}</div></div>}
                              </>
                            )}
                          {!checking && <form action={recheck.bind(null, x.id)}><button className="btn ghost" type="submit" style={{ fontSize: '.85rem' }}>{t.rerun}</button></form>}
                        </div>
                      )
                    })()}
                    <div className="row" style={{ marginTop: 12 }}>
                      {x.decision !== 'approved' && <form action={setStillStatus.bind(null, shot.id, x.id, 'frei')}><button className={i === 0 ? 'btn primary' : 'btn ghost'} type="submit">{t.approveThis}</button></form>}
                      {i === 0 && shot.stillStatus !== 'korrigieren' && x.decision !== 'approved' && <form action={setStillStatus.bind(null, shot.id, x.id, 'korrigieren')}><button className="btn ghost" type="submit">{t.needsFix}</button></form>}
                      {x.decision === 'approved' && <form action={setStillStatus.bind(null, shot.id, x.id, 'pruefung')}><button className="btn ghost" type="submit">{t.reopen}</button></form>}
                      <form action={removeTry.bind(null, shot.id, x.id)}><button className="btn ghost" type="submit">{t.deleteTry}</button></form>
                    </div>
                  </div>
                </div>
              ))}
              <p className="note">{t.checkSoon}</p>
              <details className="help"><summary>{t.help}</summary><p>{t.helpTries}</p></details>
            </article>

            <article className="panel block" id="shot-clip">
              <div className="top2"><h2 style={{ display: 'flex', alignItems: 'center' }}><span className="stepno">2</span>{t.clip}</h2><span className={`chip s-${shot.clipStatus}`}>{shot.stillStatus === 'frei' ? dict.clip[shot.clipStatus] : t.locked}</span></div>
              {shot.stillStatus === 'frei'
                ? (
                  <>
                    <div className="row"><Link className="btn primary" href={`/${lang}/video`}>{dict.nav.video}</Link></div>
                    <UploadDrop kind="clip" target={{ shotId: shot.id }} labels={{ title: t.clipDrop, sub: t.clipSub, choose: t.clipChoose, uploading: t.uploading, error: t.uploadError, tooBig: t.clipTooBig }} />
                    {clips.map((x, i) => (
                      <div className="att" key={x.id}>
                        {x.signedUrl ? <video src={x.signedUrl} controls preload="metadata" style={{ width: '100%', borderRadius: 10 }}></video> : <div className="ph"></div>}
                        <div><h3>{fill(t.clipTry, { n: clips.length - i })}</h3><p className="note">{df.format(new Date(x.created_at))}</p></div>
                      </div>
                    ))}
                  </>
                )
                : <div className="lock"><span>{t.lockNote}</span></div>}
              <details className="pickbox">
                <summary><span className="lab">{t.videoModel}</span><b>{modelLabel(vm.name)}</b><span className="chg">{t.changeModel}</span></summary>
                <h3>{t.videoModelsTitle}</h3>
                <p className="hint">{t.videoModelsHint}</p>
                <div className="picklist">
                  {videoModels.map((m) => (
                    <Link key={m.id} className={m.id === vm.id ? 'on' : undefined} href={href(im.id, m.id, 'shot-clip')} scroll={false}>
                      <b>{modelLabel(m.name)}</b><span>{m.range}, {m.maxRes}</span><span className="pick">{m.id === vm.id ? t.chosen : t.choose1}</span>
                    </Link>
                  ))}
                </div>
              </details>
              <div>
                <div className="note" style={{ marginBottom: 8 }}>{fill(short ? t.tooShort : t.fits, { dur, model: modelLabel(vm.name), min })}</div>
                {short && (
                  <>
                    <div className="trim" role="img" aria-label={`${min}: ${dur}`}>
                      <div className="keep" style={{ flex: shot.dur }}>{fill(t.keep, { x: dur })}</div>
                      <div className="cut" style={{ flex: vm.min - shot.dur }}>{fill(t.cut, { x: formatSeconds(vm.min - shot.dur, lang) })}</div>
                    </div>
                    <p className="note" style={{ marginTop: 8 }}>{fill(t.twoWays, { min })}</p>
                  </>
                )}
                <p className="note" style={{ marginTop: 8 }}>{t.clipCost}</p>
              </div>
            </article>
          </div>
          <aside className="sidepanel">
            <div className="panel sp">
              <h3>{fill(t.sideTitle, { n: shot.no })}</h3>
              <ol className="steps">
                <li className="done"><a href="#shot-bild"><span className="d2">✓</span><span className="sl">{t.sDesc}</span><span className="sr">{t.sDone}</span></a></li>
                <li className="done"><a href="#shot-prompt"><span className="d2">✓</span><span className="sl">{t.imagePrompt}</span><span className="sr">{t.sDone}</span></a></li>
                <li className="done"><a href="#shot-bilder"><span className="d2">✓</span><span className="sl">{t.attached}</span><span className="sr">{fill(t.sCount, { n: refs.length })}</span></a></li>
                <li className={tries.length > 0 ? 'done' : undefined}><a href="#shot-versuche"><span className="d2">{tries.length > 0 ? '✓' : 4}</span><span className="sl">{t.sStill}</span><span className="sr">{fill(t.tryCount, { n: tries.length })}</span></a></li>
                <li className={shot.stillStatus === 'frei' ? 'done' : shot.stillStatus === 'korrigieren' ? 'bad' : undefined}><a href="#shot-versuche"><span className="d2">{shot.stillStatus === 'frei' ? '✓' : 5}</span><span className="sl">{t.sApproval}</span><span className="sr">{dict.still[shot.stillStatus]}</span></a></li>
                <li><a href="#shot-clip"><span className="d2">6</span><span className="sl">{t.clip}</span><span className="sr">{shot.stillStatus === 'frei' ? dict.clip[shot.clipStatus] : t.sLocked}</span></a></li>
              </ol>
            </div>
            <div className="panel sp"><h3>{t.nextTitle}</h3><p className="note">{job ? t.nextRunning : shot.stillStatus === 'frei' ? t.nextClip : tries.length > 0 ? t.nextDecide : noGen ? t.nextNoGen : t.nextUpload}</p></div>
            <div className="panel sp">
              <h3>{t.notes}</h3>
              <form action={saveNotes.bind(null, shot.id)} style={{ display: 'grid', gap: 10 }}>
                <textarea className="notes" name="notes" aria-label={t.notes} defaultValue={shot.notes} maxLength={20000}></textarea>
                <button className="btn ghost" type="submit">{t.saveNotes}</button>
              </form>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
