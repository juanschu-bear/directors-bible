import { SubmitButton } from '@/components/SubmitButton'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDictionary, getLocale } from '../../dictionaries'
import { getShot, listShots, formatSeconds } from '@/lib/shots'
import { imageModels as fallbackImage, videoModels as fallbackVideo } from '@/lib/models'
import { catalog, pick, modelLabel } from '@/lib/catalog'
import { FIGURE_LINE } from '@/lib/blocks'
import { listJobs } from '@/lib/production'
import { listRules } from '@/lib/rules'
import { filmSettings, getProjectId } from '@/lib/projects'
import { GenerateButton } from '@/components/GenerateButton'
import { CopyButton } from '@/components/CopyButton'
import { UploadDrop } from '@/components/UploadDrop'
import { setStillStatus, saveNotes, recheck, useReferenceAsStill, removeTry, savePrompt } from './actions'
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
  const {aspect_ratio:ratio} = await filmSettings(projectId)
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
  const ruleName = (id: string) => id === 'composition' ? t.ruleComposition : id === 'artifacts' ? t.ruleArtifacts : id === 'cuts' ? t.ruleCuts : id === 'figures' ? t.ruleFigures : id === 'headcount' ? t.ruleHeadcount : id === 'idle' ? t.ruleIdle : id === 'action' ? t.ruleAction : bibleRules.find((r) => r.id === id)?.name ?? id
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
  // The print on the stage: the one picked in the row, else the approved one, else the newest.
  const sel = tries.find((x) => x.id === sp.try) ?? tries.find((x) => x.decision === 'approved') ?? tries[0]
  const behind = tries.filter((x) => x.id !== sel?.id).slice(0, 2)
  const verdict = (sel ? (sel.supervisor_result ?? (sel.id === tries[0]?.id ? checkRun?.result : null) ?? null) : null) as Verdict | null
  const vChecks = verdict?.checks ?? []
  const vFail = vChecks.filter((c) => c.result === 'fail'), vUnclear = vChecks.filter((c) => c.result === 'unclear'), vPass = vChecks.filter((c) => c.result === 'pass')
  const approved = sel?.decision === 'approved'
  const idx = shots.findIndex((x) => x.no === shot.no)
  const from = Math.max(0, Math.min(idx - 2, shots.length - 9))
  const reel = shots.slice(from, from + 9)
  const glow = sel?.signedUrl ?? refRows.find((r) => r.signedUrl)?.signedUrl ?? null
  const step = approved ? 2 : sel ? 1 : 0
  const short = shot.dur < vm.min
  const dur = formatSeconds(shot.dur, lang)
  const min = formatSeconds(vm.min, lang)

  const gen = (label: string, quiet: boolean) => {
    const m = catImage.find((c) => c.id === im.id)
    if (!m) return <p className="note">{dict.gen.needCatalog}</p>
    if (!m.aspectRatios.includes(ratio)) return <p className="note">{dict.studio.filtered} {ratio}</p>
    const paths = refRows.flatMap((r) => (r.asset_views?.image ? [r.asset_views.image] : [])).slice(0, m.maxRefs)
    return <GenerateButton locale={lang} attempts={3} quiet={quiet}
      input={{ projectId, shotId: shot.id, model: m.id, prompt: refRows.some((r) => r.asset_views?.assets?.kind === 'character' && r.asset_views.image) ? `${shot.prompt}\n${FIGURE_LINE}` : shot.prompt, resolution: pick(m.resolutions, ['2k', '1k']), aspectRatio: ratio, references: paths }}
      labels={{ fix: quiet ? t.fixLabel : undefined, fixHint: t.fixHint, quote: label, quoting: dict.gen.quoting, max: dict.gen.max, confirm: dict.gen.confirm, cancel: dict.gen.cancel, started: dict.gen.started, error: dict.gen.error, unknown: dict.production.priceUnknown, runTitle: t.runTitle, runText: fill(t.runText, { a: 1, m: 3 }) }} />
  }
  const checkRow = (c: { ruleId: string; result: string; note: string }, k: number) => {
    const [cls, icon, label] = resLabel[c.result] ?? ['na', '–', c.result]
    return <div className={`ci ${cls}`} key={k}><span className="ic">{icon}</span><div><h3>{ruleName(c.ruleId)} · {label}</h3><p>{c.note === 'No assessment returned.' ? t.noAssessment : c.note}</p></div></div>
  }

  return (
    <section className="screen vr" id="shot">
      {(job || checking) && <AutoRefresh seconds={6} />}
      {glow && <div className="vr-spill" style={{ backgroundImage: `url(${glow})` }}></div>}

      <nav className="vr-strip" aria-label={t.stripLabel}>
        <div className="vr-reel">
          {reel.map((x) => (
            <Link key={x.no} className={`vr-cell${x.no === shot.no ? ' cur' : ''}`} href={`/${lang}/shots/${x.no}`} aria-label={`Shot ${x.no}`} aria-current={x.no === shot.no ? 'page' : undefined}>
              <span>{x.no}</span>
              {x.thumbnailUrl && <img src={x.thumbnailUrl} alt="" />}
            </Link>
          ))}
        </div>
      </nav>

      <div className="vr-head">
        <div>
          <p className="vr-crumb"><Link href={`/${lang}/film`}>{dict.nav.board}</Link> / {fill(t.act, { n: shot.act })}, {shot.actSub}</p>
          <h1>Shot {shot.no}</h1>
          <p>{shot.desc}</p>
        </div>
        <ol className="vr-path">
          {[t.pathImage, t.pathApprove, t.pathClip].map((name, i) => <li key={name} className={i < step ? 'done' : i === step ? 'now' : undefined}><i></i>{name}</li>)}
        </ol>
      </div>

      <div className="vr-stage">
        <div className="vr-deck">
          {!job && behind[1]?.signedUrl && <Link className="vr-print vr-b2" href={`${base}?try=${behind[1].id}`} scroll={false} aria-label={t.bringFront}><img src={behind[1].signedUrl} alt="" /></Link>}
          {!job && behind[0]?.signedUrl && <Link className="vr-print vr-b1" href={`${base}?try=${behind[0].id}`} scroll={false} aria-label={t.bringFront}><img src={behind[0].signedUrl} alt="" /></Link>}
          <div className="vr-print vr-main" key={job ? 'job' : sel?.id ?? 'empty'}>
            {job ? (
              <div className="vr-dev">
                {glow && <img src={glow} alt="" />}
                <i className="vr-scan"></i>
                <div className="vr-devtext" role="status"><div><b>{t.runTitle}</b><span>{fill(t.runShort, { a: Math.max(1, job.attempt), m: job.max_attempts })}</span></div></div>
              </div>
            ) : sel?.signedUrl ? <a href={sel.signedUrl} target="_blank" rel="noreferrer"><img src={sel.signedUrl} alt={shot.desc} /></a>
              : <div className="vr-empty"><div><h2>{t.emptyTitle}</h2><p>{noGen ? fill(t.noGen, { x: refs[0] ?? '' }) : fill(t.emptyText, { n: refs.length })}</p></div></div>}
          </div>
        </div>
      </div>

      <div className="vr-console">
        <div className="vr-glass">
          {job ? (
            <div><h2>{t.runCalm}</h2><p>{t.runWhere}</p></div>
          ) : !sel ? (
            <>
              <div><h2>{noGen ? t.noGenTitle : t.makeTitle}</h2><p>{noGen ? t.nextNoGen : t.makeText}</p></div>
              <div className="vr-acts">
                {noGen ? (() => { const r = refRows.find((x) => x.asset_views?.image); return r?.asset_views ? <form action={useReferenceAsStill.bind(null, shot.id, r.asset_views.id)}><SubmitButton className="btn primary">{fill(t.noGenUse, { x: r.original_label })}</SubmitButton></form> : <p className="note">{t.refMissing}</p> })() : gen(t.makeBtn, false)}
              </div>
            </>
          ) : (
            <>
              <div>
                <h2>{approved ? t.approvedTitle : t.question}</h2>
                <p>
                  {checking && sel.id === tries[0]?.id ? t.checkRunning
                    : !verdict ? t.checkNone
                    : <><span className="ok">{fill(t.sumPass, { n: vPass.length })}</span>{vFail.length > 0 && <> · <span className="bad">{fill(t.sumFail, { n: vFail.length })}</span> {ruleName(vFail[0].ruleId)}: {vFail[0].note}</>}{vUnclear.length > 0 && <> · {fill(t.sumUnclear, { n: vUnclear.length })}</>}</>}
                </p>
              </div>
              <div className="vr-acts">
                {approved
                  ? <><Link className="btn primary" href={`/${lang}/video`}>{t.toClip}</Link><form action={setStillStatus.bind(null, shot.id, sel.id, 'pruefung')}><SubmitButton className="btn ghost">{t.reopen}</SubmitButton></form></>
                  : <><form action={setStillStatus.bind(null, shot.id, sel.id, 'frei')}><SubmitButton className="btn primary">{t.approveBtn}</SubmitButton></form>{!noGen && gen(t.regenBtn, true)}</>}
              </div>
            </>
          )}
        </div>
      </div>

      {tries.length > 0 && !job && (
        <div className="vr-tries">
          <span>{t.triesLabel}</span>
          {tries.map((x, i) => (
            <Link key={x.id} className={x.id === sel?.id ? 'on' : undefined} href={`${base}?try=${x.id}`} scroll={false} aria-label={fill(t.try, { n: tries.length - i })}>
              {x.signedUrl && <img src={x.signedUrl} alt="" />}<em>{tries.length - i}{x.decision === 'approved' ? ' ✓' : i === 0 ? ` ${t.newShort}` : ''}</em>
            </Link>
          ))}
          {sel && approved && !job && !noGen && gen(t.regenBtn, true)}
          {sel && <form action={removeTry.bind(null, shot.id, sel.id)}><SubmitButton className="btn ghost" style={{ fontSize: '.85rem' }}>{fill(t.deleteSel, { n: tries.length - tries.findIndex((x) => x.id === sel.id) })}</SubmitButton></form>}
        </div>
      )}

      <div className="vr-more">
        <p>{t.moreTitle}</p>
        <details>
          <summary>{t.whatHappens}<span>{shot.size} · {dur} · {shot.angle}</span></summary>
          <div>
            <p className="note" style={{ margin: 0 }}>{shot.action}</p>
            <dl className="facts">
              <div><dt>{t.purpose}</dt><dd>{shot.purpose}</dd></div>
              <div><dt>{t.camera}</dt><dd>{shot.move}</dd></div>
              <div><dt>{t.angle}</dt><dd>{shot.angle}</dd></div>
              <div><dt>{t.length}</dt><dd>{dur}</dd></div>
            </dl>
            {shot.vo && <div><div className="note">{t.voiceover}</div><p>{shot.vo}</p></div>}
          </div>
        </details>
        <details id="shot-prompt" open={Boolean(sp.im)}>
          <summary>{t.promptModel}<span>{modelLabel(im.name)} · {fill(t.charsShort, { n: nf.format(n) })}</span></summary>
          <div>
            <div className="top2"><span className="note">{t.imagePrompt}</span><div className="actions"><CopyButton text={shot.prompt} label={t.copy} done={t.copied} /></div></div>
            <form action={savePrompt.bind(null, shot.id)} style={{ display: 'grid', gap: 8 }}>
              <textarea className="input" name="prompt" defaultValue={shot.prompt} rows={9} maxLength={im.maxPrompt} aria-label={t.imagePrompt} style={{ width: '100%', resize: 'vertical', lineHeight: 1.5 }} required></textarea>
              <span className="note">{t.promptEditHint}</span>
              <SubmitButton className="btn primary" style={{ justifySelf: 'start' }}>{t.promptSave}</SubmitButton>
            </form>
            {refRows.some((r) => r.asset_views?.assets?.kind === 'character' && r.asset_views.image) && <><span className="note">{t.alsoSent}</span><div className="promptbox" style={{ opacity: .8 }}>{FIGURE_LINE}</div></>}
            <div className="countrow"><span>{fill(t.chars, { n: nf.format(n), max: nf.format(im.maxPrompt), model: modelLabel(im.name) })}</span><div className="meter" role="img" aria-label={`${pct} %`}><i style={{ width: `${pct}%` }}></i></div></div>
            <div className="pickbox" style={{ display: 'block' }}>
              <h3>{t.imageModelsTitle}</h3>
              <p className="hint">{t.imageModelsHint}</p>
              <div className="picklist">
                {imageModels.map((m) => (
                  <Link key={m.id} className={m.id === im.id ? 'on' : undefined} href={href(m.id, vm.id, 'shot-prompt')} scroll={false}>
                    <b>{modelLabel(m.name)}</b><span>{fill(t.imgModelDesc, { refs: m.maxRefs, res: m.maxRes, max: nf.format(m.maxPrompt) })}</span><span className="pick">{m.id === im.id ? t.chosen : t.choose1}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </details>
        <details>
          <summary>{t.attached}<span>{refs.length > im.maxRefs ? t.tooMany : fill(t.refsShort, { n: refs.length })}</span></summary>
          <div>
            {refs.length === 0 ? <p className="note">{t.noRefs}</p> : (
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
            )}
          </div>
        </details>
        <details>
          <summary>{t.ownImage}<span>{t.ownShort}</span></summary>
          <div><UploadDrop target={{ shotId: shot.id }} labels={{ title: t.dropTitle, sub: t.dropSub, choose: t.choose, uploading: t.uploading, error: t.uploadError, tooBig: t.tooBig }} /></div>
        </details>
        {sel && (
          <details>
            <summary>{t.checkDetail}<span>{verdict ? fill(t.checkSum, { p: vPass.length, f: vFail.length, u: vUnclear.length }) : t.checkNone}</span></summary>
            <div>
              {shot.needs_recheck && <div className="lock"><span>{t.recheck}</span></div>}
              {checkRun?.status === 'failed' && sel.id === tries[0]?.id && <p className="note" style={{ color: 'var(--coral)' }}>{fill(t.checkFailed, { x: checkRun.error ?? '' })}</p>}
              {vChecks.length > 0 && <div className="attlist">{[...vFail, ...vUnclear, ...vPass].map(checkRow)}</div>}
              {verdict?.promptFix && <div><div className="note">{t.promptFix}</div><div className="promptbox" style={{ marginTop: 6 }}>{verdict.promptFix}</div></div>}
              <p className="note" style={{ margin: 0 }}>{df.format(new Date(sel.created_at))} · {sel.source === 'manual' ? t.srcManual : sel.source}</p>
              <div className="row">
                {!checking && <form action={recheck.bind(null, sel.id)}><SubmitButton className="btn ghost">{t.rerun}</SubmitButton></form>}
                {!approved && shot.stillStatus !== 'korrigieren' && <form action={setStillStatus.bind(null, shot.id, sel.id, 'korrigieren')}><SubmitButton className="btn ghost">{t.needsFix}</SubmitButton></form>}
              </div>
            </div>
          </details>
        )}
        <details id="shot-clip" open={Boolean(sp.vm)}>
          <summary>{t.clip}<span>{shot.stillStatus === 'frei' ? dict.clip[shot.clipStatus] : t.locked}</span></summary>
          <div>
            {shot.stillStatus === 'frei' ? (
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
            ) : <div className="lock"><span>{t.lockNote}</span></div>}
            <div className="pickbox" style={{ display: 'block' }}>
              <h3>{t.videoModelsTitle}</h3>
              <p className="hint">{t.videoModelsHint}</p>
              <div className="picklist">
                {videoModels.map((m) => (
                  <Link key={m.id} className={m.id === vm.id ? 'on' : undefined} href={href(im.id, m.id, 'shot-clip')} scroll={false}>
                    <b>{modelLabel(m.name)}</b><span>{m.range}, {m.maxRes}</span><span className="pick">{m.id === vm.id ? t.chosen : t.choose1}</span>
                  </Link>
                ))}
              </div>
            </div>
            <p className="note" style={{ margin: 0 }}>{fill(short ? t.tooShort : t.fits, { dur, model: modelLabel(vm.name), min })}{short && ` ${fill(t.twoWays, { min })}`}</p>
            <p className="note" style={{ margin: 0 }}>{t.clipCost}</p>
          </div>
        </details>
        <details>
          <summary>{t.notes}<span>{shot.notes ? t.notesHas : t.notesNone}</span></summary>
          <div>
            <form action={saveNotes.bind(null, shot.id)} style={{ display: 'grid', gap: 10 }}>
              <textarea className="notes" name="notes" aria-label={t.notes} defaultValue={shot.notes} maxLength={20000}></textarea>
              <SubmitButton className="btn ghost" style={{ justifySelf: 'start' }}>{t.saveNotes}</SubmitButton>
            </form>
          </div>
        </details>
      </div>
    </section>
  )
}
