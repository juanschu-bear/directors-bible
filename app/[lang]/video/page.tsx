import { approvedStudioPlan } from '@/lib/stages'
import { matchStudioPlan } from '@/lib/studio-plan'
import { previewOrder } from '@/lib/previs'
import { SubmitButton } from '@/components/SubmitButton'
import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { planBlocks, blockPrompt, masterPrompt } from '@/lib/blocks'
import { formatSeconds, listShots } from '@/lib/shots'
import { listBlocks, listMediaExports } from '@/lib/video'
import { shotsWithoutAction } from '@/lib/video-plan'
import { VirtualStudio } from '@/components/VirtualStudio'
import { PhotoStudio } from '@/components/PhotoStudio'
import { filmSettings, getProjectId } from '@/lib/projects'
import { catalog, pick } from '@/lib/catalog'
import { listJobs } from '@/lib/production'
import { CopyButton } from '@/components/CopyButton'
import { GenerateButton } from '@/components/GenerateButton'
import { CharacterViewsButton } from '@/components/CharacterViewsButton'
import { UploadDrop } from '@/components/UploadDrop'
import { AutoRefresh } from '@/components/AutoRefresh'
import { VoiceScript } from '@/components/VoiceScript'
import { setupBlock, split, merge, decide, finalCut, setNarrator, layOut, setLine, addVoiceOnly } from './actions'
import { VoiceCast } from '@/components/VoiceCast'
import { NarrationPanel } from '@/components/NarrationPanel'
import { listNarration } from '@/lib/narration'
import { RecordLineButton } from '@/components/RecordLineButton'
import { ModelResolution } from '@/components/ModelResolution'
import { buzzyAudioLinks, listVoiceLines } from '@/lib/voices'
import { listAssets } from '@/lib/assets'
import { loc } from '@/lib/loc'

export const instant = false

const fill = (s: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)

export default async function VideoPage({ searchParams }: PageProps<'/[lang]/video'>) {
  const laid = (await searchParams).blocks
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.video
  const g = dict.gen
  const [shots, blocks, exportsList, catalogModels, projectId, jobs, voiceLines, assets] = await Promise.all([listShots(), listBlocks(), listMediaExports(), catalog('clip'), getProjectId(), listJobs(), listVoiceLines(), listAssets()])
  const [audioLinks, narration] = await Promise.all([buzzyAudioLinks(), listNarration()])
  const [project,approved]=await Promise.all([filmSettings(projectId),shots.length?approvedStudioPlan(projectId):undefined])
  const studioFor=matchStudioPlan(approved)
  const ratio = project.aspect_ratio
  const models = catalogModels.filter(m => m.aspectRatios.includes(ratio))
  const figures = assets.filter((a) => a.kind === 'character')
  const speakers = [...figures].sort((a, b) => Number(voiceLines.some((l) => l.speakerId === b.id)) - Number(voiceLines.some((l) => l.speakerId === a.id))).map((a) => ({ assetId: a.id, name: loc(a.name_i18n, lang, a.name), voiceId: a.voice_id, voiceName: a.voice_name, previewUrl: a.voice_preview_url, voiceSource: (a.voice_source === 'account' ? 'account' : 'buzzy') as 'account' | 'buzzy', shots: voiceLines.filter((l) => l.speakerId === a.id).map((l) => l.no), lines: voiceLines.filter((l) => l.speakerId === a.id).map((l) => l.line) }))
  const voiceBusy = voiceLines.some((l) => l.running)
  const resOf = (m: { resolutions: string[] }, quality: string) => (quality === 'draft' ? pick(m.resolutions, ['480p', '720p']) : pick(m.resolutions, ['1080p', '720p']))
  // Clip jobs that are still on their way, by block. The block shows the state itself and the page keeps refreshing.
  const live = new Map(jobs.filter((j) => j.block_id && !['complete', 'failed', 'needs_juan', 'quoted', 'cancelled'].includes(j.status)).map((j) => [j.block_id as string, j]))
  const failed = new Map(jobs.filter((j) => j.block_id && ['failed', 'needs_juan'].includes(j.status)).reverse().map((j) => [j.block_id as string, j]))
  const filmDuration = shots.reduce((sum, s) => sum + s.dur, 0)
  // What the blocks cover: the whole film, or the shots picked for a short version.
  const inBlocks = shots.filter((s) => blocks.some((b) => s.no >= b.shot_from && s.no <= b.shot_to))
  const staging = previewOrder(shots, blocks)
  const totalDuration = blocks.length ? inBlocks.reduce((sum, s) => sum + s.dur, 0) : filmDuration
  const hasClips = blocks.some((b) => b.tries.length > 0) || jobs.some((j) => j.block_id)
  const sec = (n: number) => formatSeconds(n, lang)
  const df = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' })
  const running = exportsList.some((e) => e.status === 'pending' || e.status === 'running')
  const upLabels = { title: dict.shot.clipDrop, sub: dict.shot.clipSub, choose: dict.shot.clipChoose, uploading: dict.shot.uploading, error: dict.shot.uploadError, tooBig: dict.shot.clipTooBig }

  return (
    <section className="screen" id="video">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_video.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_video.jpg" alt="" />
      </div>
      <div className="wrap">
        {(running || live.size > 0 || voiceBusy || narration.some((l) => l.running)) && <AutoRefresh seconds={8} />}
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        <PhotoStudio key={projectId+"-photos"} labels={dict.studio} format={ratio}/>
        {staging.length > 0 && <VirtualStudio key={projectId} projectId={projectId} labels={dict.studio} format={ratio}
          models={models} blocks={blocks.map(b=>{
            const model=models.find(m=>m.id===b.model)
            return {count:shots.filter(s=>s.no>=b.shot_from && s.no<=b.shot_to).length,
              duration:b.generation_duration,model:b.model,resolution:b.resolution ?? (model?resOf(model,b.quality):'')}
          })}
          takes={staging.map(s => ({studio:studioFor(s),id:s.id,no:s.no,move:s.move,angle:s.angle,size:s.size,dur:s.dur,desc:s.desc,purpose:s.purpose,vo:s.vo,action:s.action,reference:s.stillPath ? s.thumbnailUrl : null}))} />}
        {models.length < catalogModels.length && <p className="note">{dict.studio.filtered} {ratio}</p>}
        <div className="shotgrid">
          <div className="stack">
            <p className="note">{fill(t.sum, { n: blocks.length, dur: sec(totalDuration) })}</p>
            {shots.length > 0 && (
              <form action={layOut} className="pickbox" style={{ padding: '1.25rem 1.5rem', display: 'grid', gap: 10, borderColor: blocks.length === 0 ? 'var(--brass)' : undefined }}>
                <input type="hidden" name="lang" value={lang} />
                <strong style={{ fontSize: '1.15rem' }}>{blocks.length === 0 ? t.layTitle : t.pickTitle}</strong>
                <p className="note" style={{ margin: 0 }}>{fill(t.pickText, { n: shots.length, dur: sec(filmDuration) })}</p>
                {laid === 'done' && <p role="status" style={{ margin: 0, color: 'var(--teal)', fontWeight: 650 }}>{fill(t.pickDone, { n: blocks.length, shots: inBlocks.length, dur: sec(totalDuration) })}</p>}
                {laid === 'no_shots' && <p role="alert" style={{ margin: 0, color: 'var(--coral)', fontWeight: 650 }}>{t.pickNone}</p>}
                {hasClips && <p className="note" style={{ margin: 0 }}>{t.pickKeeps}</p>}
                <div className="field"><label htmlFor="pick-shots">{t.pickLabel}</label><input className="input" id="pick-shots" name="shots" placeholder={t.pickHint} inputMode="text" autoComplete="off" /></div>
                <SubmitButton className="btn primary" style={{ justifySelf: 'start' }}>{t.pickDo}</SubmitButton>
              </form>
            )}
            <div className="pickbox" style={{ padding: '1.25rem 1.5rem', display: 'grid', gap: 10 }}>
              <strong style={{ fontSize: '1.15rem' }}>{t.handTitle}</strong>
              <p className="note" style={{ margin: 0 }}>{t.handText}</p>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a className="btn primary" style={{ justifySelf: 'start' }} href="/api/exports?format=handover&block=all" download>{t.handPlan}</a>
              <p className="note" style={{ margin: 0 }}>{t.handPlanNote}</p>
            </div>
            {(() => {
              // The first block that is set up is the template: its model and quality go to every block that has no approved clip yet.
              const tpl = blocks.find((b) => b.model && models.some((m) => m.id === b.model))
              const m = tpl && models.find((x) => x.id === tpl.model)
              const open = blocks.filter((b) => !b.tries.some((x) => x.kind === 'clip' && x.decision === 'approved') && !live.has(b.id))
              const done = blocks.length - blocks.filter((b) => !b.tries.some((x) => x.kind === 'clip' && x.decision === 'approved')).length
              if (open.length === 0 && live.size === 0) return null
              return (
                <div className="pickbox" style={{ padding: '1.25rem 1.5rem', display: 'grid', gap: 10 }}>
                  <strong style={{ fontSize: '1.15rem' }}>{t.allTitle}</strong>
                  <p className="note" style={{ margin: 0 }}>{fill(t.allState, { done, n: blocks.length, live: live.size })}</p>
                  {tpl && m ? (
                    <>
                      <p className="note" style={{ margin: 0 }}>{fill(t.allWith, { m: m.name, q: tpl.resolution ?? resOf(m, tpl.quality) })}</p>
                      {open.length > 0 && <CharacterViewsButton primary locale={lang} action="allBlocks"
                        input={{ projectId, model: m.id, quality: tpl.quality === 'final' ? 'final' : 'draft', resolution: tpl.resolution ?? resOf(m, tpl.quality), aspectRatio: ratio, maxRefs: m.maxRefs }}
                        labels={{ quote: fill(t.allBtn, { n: open.length }), quoting: g.quoting, max: t.allMax, confirm: g.confirm, cancel: g.cancel, started: t.runStarted, error: g.error, unknown: fill(t.allUnknown, { n: open.length }), skipped: t.allSkipped, none: t.allNone }} />}
                    </>
                  ) : <p className="note" style={{ margin: 0 }}>{t.allNeed}</p>}
                </div>
              )
            })()}
            {voiceLines.length > 0 && (
              <article className="panel block" id="stimmen">
                <div className="top2"><h2>{t.vTitle}</h2></div>
                <p className="note">{t.vLead}</p>
                <div>
                  <div className="stepno">1</div>
                  <h3 style={{ margin: '6px 0' }}>{t.vStep1}</h3>
                  <p className="note">{t.vStep1Text}</p>
                  <form action={addVoiceOnly} className="lock" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', margin: '8px 0' }}>
                    <span style={{ flex: '1 1 16rem' }}><b>{t.voTitle}</b><br /><span className="note">{t.voText}</span></span>
                    <input className="input" name="name" required maxLength={200} defaultValue={figures.some((a) => a.name === 'Extended Expert') ? '' : 'Extended Expert'} placeholder={t.voName} aria-label={t.voName} style={{ minWidth: '14rem' }} />
                    <SubmitButton className="btn ghost">{t.voAdd}</SubmitButton>
                  </form>
                  <details className="help" style={{ margin: '8px 0 4px' }}>
                    <summary>{t.lineEdit}</summary>
                    <p className="note">{t.lineEditText}</p>
                    {voiceLines.map((l) => (
                      <form key={l.shotId} action={setLine.bind(null, l.shotId)} style={{ display: 'grid', gap: 8, padding: '10px 0' }}>
                        <label htmlFor={`line-${l.shotId}`}><b>Shot {l.no}</b></label>
                        <textarea className="input" id={`line-${l.shotId}`} name="line" defaultValue={l.line} required style={{ minHeight: 70 }}></textarea>
                        <SubmitButton className="btn ghost" style={{ justifySelf: 'start' }}>{t.lineSave}</SubmitButton>
                      </form>
                    ))}
                  </details>
                  {voiceLines.filter((l) => !l.speakerId).map((l) => (
                    <form key={l.shotId} action={setNarrator.bind(null, l.shotId)} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '10px 0' }}>
                      <span style={{ flex: '1 1 16rem' }}><b>Shot {l.no}:</b> {l.line}</span>
                      <select className="input" name="assetId" required defaultValue="" style={{ minWidth: '14rem' }} aria-label={t.vWho}>
                        <option value="" disabled>{t.vWho}</option>
                        {figures.map((a) => <option key={a.id} value={a.id}>{loc(a.name_i18n, lang, a.name)}</option>)}
                      </select>
                      <SubmitButton className="btn ghost">{t.vSetWho}</SubmitButton>
                    </form>
                  ))}
                  <VoiceCast speakers={speakers} labels={{ load: t.vLoad, loading: t.vLoading, loadError: t.vLoadError, search: t.vSearch, choose: t.vChoose, save: t.vSave, saved: t.vSaved, none: t.vNone, current: t.vCurrent, shots: t.vShots, count: t.vCount, library: t.vLibrary, libraryNote: t.vLibraryNote, libraryNoteMine: t.vLibraryNoteMine, acctTitle: t.vAcctTitle, acctLead: t.vAcctLead, acctKey: t.vAcctKey, acctConnect: t.vAcctConnect, acctConnecting: t.vAcctConnecting, acctOn: t.vAcctOn, acctOff: t.vAcctOff, acctOffDone: t.vAcctOffDone, acctTip: t.vAcctTip, srcMine: t.vSrcMine, srcBuzzy: t.vSrcBuzzy, srcNeed: t.vSrcNeed, tagMine: t.vTagMine, tagBuzzy: t.vTagBuzzy, empty: t.vEmpty, forWho: t.vForWho, says: t.vSays, give: t.vGive, giving: t.vGiving, given: t.vGiven, play: t.vPlay, stop: t.vStop, fAll: t.vFAll, fLang: t.vFLang, fGender: t.vFGender, fAge: t.vFAge, female: t.vFemale, male: t.vMale, young: t.vYoung, middle: t.vMiddle, old: t.vOld, more: t.vMore, change: t.vChange, pickNow: t.vPickNow, close: t.vClose, noLine: t.vNoLine, noLineNote: t.vNoLineNote, errInvalid: t.vErrInvalid, errQuota: t.vErrQuota, errVoice: t.vErrVoice, errNot: t.vErrNot, errOther: t.vErrOther }} />
                </div>
                <div>
                  <div className="stepno">2</div>
                  <h3 style={{ margin: '6px 0' }}>{t.vStep2}</h3>
                  <p className="note">{t.vStep2Text}</p>
                  {voiceLines.some((l) => l.takes.every((x) => x.decision !== 'approved') && !l.running) && (
                    <CharacterViewsButton primary locale={lang} action="quoteAllVoiceLines"
                      input={{ projectId, model: 'eleven_v4' }}
                      labels={{ quote: t.vMake, quoting: g.quoting, max: t.vMax, confirm: g.confirm, cancel: g.cancel, started: t.vStarted, error: g.error, unknown: t.vUnknown, skipped: t.vSkipped, none: t.vNoneReady, chars: t.vChars }} />
                  )}
                </div>
                <div>
                  <div className="stepno">3</div>
                  <h3 style={{ margin: '6px 0' }}>{t.vStep3}</h3>
                  <p className="note">{t.vStep3Text}</p>
                  {audioLinks.count > 0 && (
                    <div className="vc-links">
                      <b>{t.vLinksTitle}</b>
                      <p className="note" style={{ margin: 0 }}>{fill(t.vLinksNote, { n: audioLinks.count })}</p>
                      <div><CopyButton text={audioLinks.text} label={t.vLinks} done={t.vLinksDone} /></div>
                    </div>
                  )}
                  {voiceLines.map((l) => {
                    const who = figures.find((a) => a.id === l.speakerId)
                    return (
                      <div key={l.shotId} style={{ padding: '14px 0', borderTop: '1px solid var(--line)', display: 'grid', gap: 8 }}>
                        <div><b>Shot {l.no}</b>{who && <> · {loc(who.name_i18n, lang, who.name)}</>} <span className="note">{l.line}</span></div>
                        {l.running && <div><p className="note" style={{ margin: 0 }}>{t.vRunning}</p><div className="progress" aria-hidden="true"><i></i></div></div>}
                        {l.failed && <p className="note" style={{ color: 'var(--coral)', margin: 0 }}>{t.runFailed}</p>}
                        {!l.running && l.takes.length === 0 && !l.failed && <p className="note" style={{ margin: 0 }}>{t.vNoTake}</p>}
                        {!l.running && l.speakerId && l.takes.every((x) => x.decision !== 'approved') && <RecordLineButton projectId={projectId} shotId={l.shotId} again={l.takes.length > 0} locale={lang} labels={{ record: t.vOne, again: t.vOneAgain, quoting: g.quoting, cost: t.vOneCost, costBuzzy: t.vOneCostBuzzy, confirm: g.confirm, cancel: g.cancel, started: t.vStarted, error: t.vOneError }} />}
                        {l.takes.map((x, i) => (
                          <div key={x.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                            <span className="note">{fill(t.vTake, { n: l.takes.length - i })}</span>
                            {x.url && <audio controls preload="metadata" src={`/api/takes?id=${x.id}`} style={{ flex: '1 1 16rem', minWidth: 0 }}></audio>}
                            {x.decision === 'approved' ? <span className="chip s-frei">{t.approved}</span> : <form action={decide.bind(null, x.id, 'approved')}><SubmitButton className="btn primary">{t.vApprove}</SubmitButton></form>}
                            {x.decision !== 'rejected' && x.decision !== 'approved' && <form action={decide.bind(null, x.id, 'rejected')}><SubmitButton className="btn ghost">{t.rejectClip}</SubmitButton></form>}
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              </article>
            )}
            <article className="panel block" id="erzaehlung">
              <div className="top2"><h2>{t.nTitle}</h2></div>
              <p className="note">{t.nLead}</p>
              <NarrationPanel projectId={projectId} lines={narration} shotCount={shots.length} decide={decide} locale={lang}
                speakers={figures.map((a) => ({ id: a.id, name: loc(a.name_i18n, lang, a.name), voiceName: a.voice_name }))}
                labels={{ line: t.nLine, text: t.nText, from: t.nFrom, to: t.nTo, speaker: t.nSpeaker, noSpeaker: t.nNoSpeaker, noVoice: t.nNoVoice, add: t.nAdd, remove: t.nRemove, save: t.nSave, saving: t.nSaving, saved: t.nSaved, unsaved: t.nUnsaved, saveFirst: t.nSaveFirst, recordAll: t.nRecordAll, record: t.vOne, again: t.vOneAgain, quoting: g.quoting, cost: t.vOneCost, costBuzzy: t.vOneCostBuzzy, confirm: g.confirm, cancel: g.cancel, started: t.vStarted, nothing: t.nNothing, running: t.vRunning, failed: t.runFailed, noTake: t.vNoTake, take: t.vTake, approve: t.vApprove, approved: t.approved, reject: t.rejectClip, empty: t.nEmpty, errVoice: t.nErrVoice, errSpeaker: t.nErrSpeaker, errAccount: t.nErrAccount, errRunning: t.nErrRunning, errRange: t.nErrRange, errOther: t.nErrOther }} />
              {audioLinks.count > 0 && <p className="note" style={{ marginBottom: 0 }}>{t.nLinks}</p>}
            </article>
            {blocks.map((b, bi) => {
              const list = shots.filter((s) => s.no >= b.shot_from && s.no <= b.shot_to)
              const agent = planBlocks(shots, [[b.shot_from, b.shot_to]])[0]
              const model = models.find((m) => m.id === b.model)
              const agentText = agent ? blockPrompt(agent, `Model: ${model?.name ?? 'Seedance'}${b.quality === 'draft' ? ' Draft' : ''}. Aspect ratio: ${ratio}.`, shots.length, project) : ''
              const clips = b.tries.filter((x) => x.kind === 'clip').sort((x, y) => y.created_at.localeCompare(x.created_at))
              const lines = list.filter((s) => s.vo)
              const next = blocks[bi + 1]
              const ready = model && b.generation_duration
              // A shot without an action gets no clip offer: the seconds would be idle, and the check would fail the clip anyway.
              const idle = shotsWithoutAction(list)
              // The approved still of every shot in the block goes along, in shot order, as many as the model accepts.
              const withStill = list.filter((s) => s.stillPath)
              const sent = model ? withStill.slice(0, model.maxRefs) : withStill
              const refs = sent.map((s) => s.stillPath as string)
              const job = live.get(b.id)
              const lastFail = !job && clips.length === 0 ? failed.get(b.id) : undefined
              return (
                <article className="panel block" key={b.id} id={`block-${b.position}`}>
                  <div className="top2">
                    <h2>{fill(t.block, { n: bi + 1 })}</h2>
                    <div className="actions">{/* eslint-disable-next-line @next/next/no-html-link-for-pages */}<a className="btn primary" href={`/api/exports?format=handover&block=${b.id}`} download>{t.handBlock}</a>{agentText && <CopyButton text={agentText} label={t.agentCopy} done={t.copied} />}</div>
                  </div>
                  <div className="sub"><span><b>{fill(t.shots, { a: b.shot_from, b: b.shot_to })}</b></span><span>{sec(b.plan.duration)}</span>{b.generation_duration && <span>{fill(t.genDuration, { x: sec(b.generation_duration) })}</span>}</div>
                  <div style={{ display: 'grid', gap: 12 }}>
                    {clips.some((x) => x.decision === 'pending') && <p className="lock" role="status" style={{ borderColor: 'var(--teal)', background: 'var(--tealbg)', fontWeight: 650 }}>{t.clipReady}</p>}
                    {clips.length > 0 && <div className="note">{t.clips}</div>}
                    {clips.map((x, i) => (
                      <div className="att" key={x.id}>
                        {x.signedUrl ? <video src={x.signedUrl} controls preload="metadata" style={{ width: '100%', borderRadius: 10 }}></video> : <div className="ph"></div>}
                        <div>
                          <h3>{fill(dict.shot.clipTry, { n: clips.length - i })} {x.decision === 'approved' && <span className="chip s-frei">{t.approved}</span>}{x.decision === 'rejected' && <span className="chip s-korrigieren">{t.rejected}</span>}</h3>
                          <p className="note">{df.format(new Date(x.created_at))}</p>
                          <div className="row" style={{ marginTop: 10 }}>
                            {x.decision !== 'approved' && <form action={decide.bind(null, x.id, 'approved')}><SubmitButton className="btn primary">{t.approveClip}</SubmitButton></form>}
                            {x.decision !== 'rejected' && <form action={decide.bind(null, x.id, 'rejected')}><SubmitButton className="btn ghost">{t.rejectClip}</SubmitButton></form>}
                          </div>
                        </div>
                      </div>
                    ))}
                    <details className="help"><summary>{t.clipOwn}</summary><div style={{ marginTop: 10 }}><UploadDrop kind="clip" target={{ blockId: b.id }} labels={upLabels} /></div></details>
                  </div>
                  <div>
                    <div className="note" style={{ marginBottom: 8 }}>{t.cuts}</div>
                    <div className="trim" role="img" aria-label={t.cuts} style={{ height: 'auto', minHeight: 40 }}>
                      {b.plan.cuts.map((c, i) => (
                        <Link key={c.shot} href={`/${lang}/shots/${c.shot}`} title={`Shot ${c.shot}: ${sec(c.start)} – ${sec(c.end)}`}
                          style={{ flex: c.duration, display: 'grid', placeItems: 'center', padding: '8px 4px', textDecoration: 'none', background: 'var(--teal)', color: 'var(--bg)', borderLeft: i ? '3px solid var(--surface)' : 'none', fontWeight: 600 }}>
                          {`Shot ${c.shot}`}
                        </Link>
                      ))}
                    </div>
                    <p className="note" style={{ marginTop: 8 }}>{b.plan.cuts.map((c) => `Shot ${c.shot}: ${sec(c.start)} – ${sec(c.end)}`).join(' · ')}</p>
                  </div>
                  <div>
                    <div className="note" style={{ marginBottom: 8 }}>{t.sendTitle}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      {list.map((s) => {
                        const goes = sent.includes(s)
                        return (
                          <Link key={s.no} href={`/${lang}/shots/${s.no}`} style={{ width: 150, textDecoration: 'none', color: 'inherit', opacity: goes ? 1 : .55 }}>
                            {s.thumbnailUrl ? <img src={s.thumbnailUrl} alt="" loading="lazy" style={{ width: '100%', aspectRatio: ratio.replace(':',' / '), objectFit: 'cover', borderRadius: 10, display: 'block' }} /> : <div className="ph" style={{ aspectRatio: ratio.replace(':',' / '), borderRadius: 10 }}></div>}
                            <span className="note" style={{ display: 'block', marginTop: 4 }}>{`Shot ${s.no}`} · {goes ? t.sendYes : s.stillPath ? t.sendOver : t.sendNo}</span>
                          </Link>
                        )
                      })}
                    </div>
                    {withStill.length < list.length && <p className="note" style={{ marginTop: 8, color: 'var(--coral)' }}>{t.sendWarn}</p>}
                  </div>
                  {lines.length > 0 && <div><div className="note" style={{ marginBottom: 8 }}>{t.dialogue}</div>{lines.map((s) => <p key={s.no}><b>Shot {s.no}:</b> {s.vo}</p>)}</div>}

                  {ready && model && (
                    <div className="pickbox" style={{ padding: '.9rem 1.1rem', display: 'flex', flexWrap: 'wrap', gap: '6px 18px', alignItems: 'baseline' }}>
                      <strong>{fill(t.modelLine, { m: model.name })}</strong>
                      <span className="note">{fill(t.resLine, { r: b.resolution ?? resOf(model, b.quality) })}</span>
                      <span className="note">{b.strategy === 'single' ? t.sSingle : t.sCombined}</span>
                    </div>
                  )}
                  <details className="help" open={!ready && models.length > 0}>
                    <summary>{ready ? t.setupChange : t.setup}</summary>
                    {models.length === 0 ? <p className="note" style={{ marginTop: 10 }}>{g.needCatalog}</p> : (
                      <form action={setupBlock.bind(null, b.id)} style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                        <ModelResolution id={b.id} models={models.map((m) => ({ id: m.id, name: m.name, resolutions: m.resolutions }))} model={model?.id ?? models[0].id} resolution={b.resolution ?? (model ? resOf(model, b.quality) : '')} labels={{ model: t.model, resolution: t.resolution, hint: t.resolutionHint }} />
                        <div className="field"><label htmlFor={`s-${b.id}`}>{t.strategy}</label><select className="input" id={`s-${b.id}`} name="strategy" defaultValue={b.strategy}><option value="combined">{t.sCombined}</option><option value="single">{t.sSingle}</option></select></div>
                        <div className="field"><label htmlFor={`f-${b.id}`}>{t.form}</label><select className="input" id={`f-${b.id}`} name="promptForm" defaultValue={b.prompt_form}><option value="continuous">{t.fContinuous}</option><option value="timestamped">{t.fTimestamped}</option></select><span className="note">{t.formHint}</span></div>
                        <SubmitButton className="btn ghost" style={{ justifySelf: 'start' }}>{t.saveSetup}</SubmitButton>
                      </form>
                    )}
                    <details className="help" style={{ marginTop: 14 }}>
                    <summary>{t.reshape}</summary>
                    <p className="note">{t.reshapeText}</p>
                    <div className="row" style={{ marginTop: 10, alignItems: 'end' }}>
                      {b.shot_to > b.shot_from && (
                        <form action={split.bind(null, b.id)} style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
                          <div className="field"><label htmlFor={`sp-${b.id}`}>{t.split}</label><select className="input" id={`sp-${b.id}`} name="afterShot">{list.slice(0, -1).map((s) => <option key={s.no} value={s.no}>{s.no}</option>)}</select></div>
                          <SubmitButton className="btn ghost">{t.doSplit}</SubmitButton>
                        </form>
                      )}
                      {next && <form action={merge.bind(null, b.id, next.id)}><SubmitButton className="btn ghost">{t.mergeNext}</SubmitButton></form>}
                    </div>
                    </details>
                  </details>

                  {ready && idle.length > 0 && (
                    <div className="lock idle-lock" role="status">
                      <span className="idle-dot" aria-hidden="true"></span>
                      <div>
                        <b>{t.noActionTitle}</b>
                        <p className="note" style={{ margin: '4px 0 0' }}>{fill(idle.length === 1 ? t.noAction1 : t.noActionN, { n: idle.length })} {idle.map((s, i) => <span key={s.no}>{i > 0 && ', '}<Link href={`/${lang}/shots/${s.no}`}>{`Shot ${s.no}`}</Link></span>)}. {t.noActionHow}</p>
                      </div>
                    </div>
                  )}
                  {ready && idle.length === 0 ? (
                    <div style={{ display: 'grid', gap: 8 }}>
                      <div className="note">{t.platformPrompt}</div>
                      <div className="promptbox" style={{ whiteSpace: 'pre-wrap' }}>{b.prompt || b.plan.prompt}</div>
                      {b.prompt && !b.prompt.startsWith(b.plan.prompt.slice(0, 60)) && <p className="note" style={{ color: 'var(--coral)', margin: 0 }}>{t.promptOld}</p>}
                      {job ? <div className="pickbox" style={{ padding: '1rem 1.25rem' }}><strong>{t.runTitle}</strong><p className="note" style={{ margin: '4px 0 0' }}>{fill(t.runText, { time: df.format(new Date(job.created_at)) })}</p><div className="progress" aria-hidden="true"><i></i></div></div> : <>
                      {lastFail && <p className="note" style={{ color: 'var(--coral)' }}>{t.runFailed}</p>}
                      <GenerateButton locale={lang} attempts={1}
                        input={{ projectId, blockId: b.id, model: model.id, prompt: b.prompt || b.plan.prompt, resolution: b.resolution ?? resOf(model, b.quality), aspectRatio: ratio, duration: b.generation_duration, references: refs }}
                        labels={{ quote: g.clip, quoting: g.quoting, max: g.maxClip, confirm: g.confirm, cancel: g.cancel, started: t.runStarted, error: g.error, unknown: dict.production.priceUnknown }} /></>}
                    </div>
                  ) : !ready && models.length > 0 && <p className="lock" style={{ borderColor: 'var(--brass)' }}>{t.notSetup}</p>}

                </article>
              )
            })}
          </div>
          <aside className="sidepanel">
            <div className="panel sp" style={{ display: 'grid', gap: 12 }}>
              <h3>{t.final}</h3>
              <p className="note">{t.finalLead}</p>
              <form action={finalCut}><SubmitButton className="btn primary">{t.makeFinal}</SubmitButton></form>
              {exportsList.map((e) => (
                <div key={e.id} style={{ display: 'grid', gap: 6, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
                  <span className="note">{df.format(new Date(e.created_at))}</span>
                  {e.signedUrl ? <div className="row"><a className="btn ghost" href={e.signedUrl}>{t.download}</a>{e.edlUrl && <a className="btn ghost" href={e.edlUrl}>{t.edl}</a>}</div>
                    : e.status === 'failed' ? <span className="note" style={{ color: 'var(--coral)' }}>{fill(t.exportFailed, { x: e.error ?? '' })}</span>
                    : <span className="note">{t.exportRunning}</span>}
                </div>
              ))}
            </div>
            <div className="panel sp" style={{ display: 'grid', gap: 10 }}>
              <h3>{t.voice}</h3>
              <p className="note">{t.voiceLead}</p>
              <VoiceScript labels={{ make: t.makeVoice, busy: dict.write.running, copy: t.voiceCopy, copied: t.copied, error: dict.production.failed }} />
            </div>
            <div className="panel sp">
              <h3>{t.howTitle}</h3>
              <ol className="steps">
                {[t.how1, t.how2, t.how3, t.how4].map((x, i) => (
                  <li key={i}><a><span className="d2">{i + 1}</span><span className="sl" style={{ whiteSpace: 'normal' }}>{x}</span></a></li>
                ))}
              </ol>
              <p className="note" style={{ marginTop: 10 }}>{fill(t.promptSrc, { name: masterPrompt.name })}</p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
