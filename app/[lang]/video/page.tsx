import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { planBlocks, blockPrompt, masterPrompt } from '@/lib/blocks'
import { formatSeconds, listShots } from '@/lib/shots'
import { listBlocks, listMediaExports } from '@/lib/video'
import { getProjectId } from '@/lib/projects'
import { catalog, pick } from '@/lib/catalog'
import { CopyButton } from '@/components/CopyButton'
import { GenerateButton } from '@/components/GenerateButton'
import { UploadDrop } from '@/components/UploadDrop'
import { AutoRefresh } from '@/components/AutoRefresh'
import { VoiceScript } from '@/components/VoiceScript'
import { setupBlock, split, merge, decide, finalCut } from './actions'

export const instant = false

const fill = (s: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)

export default async function VideoPage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.video
  const g = dict.gen
  const [shots, blocks, exportsList, models, projectId] = await Promise.all([listShots(), listBlocks(), listMediaExports(), catalog('clip'), getProjectId()])
  const totalDuration = shots.reduce((sum, s) => sum + s.dur, 0)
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
        {running && <AutoRefresh seconds={8} />}
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        <div className="shotgrid">
          <div className="stack">
            <p className="note">{fill(t.sum, { n: blocks.length, dur: sec(totalDuration) })}</p>
            {blocks.map((b, bi) => {
              const list = shots.filter((s) => s.no >= b.shot_from && s.no <= b.shot_to)
              const agent = planBlocks(shots, [[b.shot_from, b.shot_to]])[0]
              const model = models.find((m) => m.id === b.model)
              const agentText = agent ? blockPrompt(agent, `Model: ${model?.name ?? 'Seedance'}${b.quality === 'draft' ? ' Draft' : ''}. Aspect ratio: 16:9.`, shots.length) : ''
              const clips = b.tries.filter((x) => x.kind === 'clip').sort((x, y) => y.created_at.localeCompare(x.created_at))
              const lines = list.filter((s) => s.vo)
              const next = blocks[bi + 1]
              const ready = model && b.generation_duration
              const refs = Array.isArray(b.reference_paths) ? (b.reference_paths as string[]) : []
              return (
                <article className="panel block" key={b.id} id={`block-${b.position}`}>
                  <div className="top2">
                    <h2>{fill(t.block, { n: bi + 1 })}</h2>
                    <div className="actions">{agentText && <CopyButton text={agentText} label={t.agentCopy} done={t.copied} />}</div>
                  </div>
                  <div className="sub"><span><b>{fill(t.shots, { a: b.shot_from, b: b.shot_to })}</b></span><span>{sec(b.plan.duration)}</span>{b.generation_duration && <span>{fill(t.genDuration, { x: sec(b.generation_duration) })}</span>}</div>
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
                  {agent && (
                    <div>
                      <div className="note" style={{ marginBottom: 8 }}>{t.upload}</div>
                      <div className="rulechips">{agent.refs.map((r) => <span key={r}>{r}</span>)}</div>
                      {agent.missing.length > 0 && <p className="note" style={{ marginTop: 8 }}>{t.missing}: {agent.missing.join(', ')}</p>}
                    </div>
                  )}
                  {lines.length > 0 && <div><div className="note" style={{ marginBottom: 8 }}>{t.dialogue}</div>{lines.map((s) => <p key={s.no}><b>Shot {s.no}:</b> {s.vo}</p>)}</div>}

                  <details className="help" open={!ready && models.length > 0}>
                    <summary>{t.setup}</summary>
                    {models.length === 0 ? <p className="note" style={{ marginTop: 10 }}>{g.needCatalog}</p> : (
                      <form action={setupBlock.bind(null, b.id)} style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                        <div className="field"><label htmlFor={`m-${b.id}`}>{t.model}</label><select className="input" id={`m-${b.id}`} name="model" defaultValue={b.model ?? models[0].id}>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
                        <div className="field"><label htmlFor={`q-${b.id}`}>{t.quality}</label><select className="input" id={`q-${b.id}`} name="quality" defaultValue={b.quality}><option value="draft">{t.draft}</option><option value="final">{t.final}</option></select></div>
                        <div className="field"><label htmlFor={`s-${b.id}`}>{t.strategy}</label><select className="input" id={`s-${b.id}`} name="strategy" defaultValue={b.strategy}><option value="combined">{t.sCombined}</option><option value="single">{t.sSingle}</option></select></div>
                        <div className="field"><label htmlFor={`f-${b.id}`}>{t.form}</label><select className="input" id={`f-${b.id}`} name="promptForm" defaultValue={b.prompt_form}><option value="continuous">{t.fContinuous}</option><option value="timestamped">{t.fTimestamped}</option></select></div>
                        <button className="btn ghost" type="submit" style={{ justifySelf: 'start' }}>{t.saveSetup}</button>
                      </form>
                    )}
                    <div className="row" style={{ marginTop: 14, alignItems: 'end' }}>
                      {b.shot_to > b.shot_from && (
                        <form action={split.bind(null, b.id)} style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
                          <div className="field"><label htmlFor={`sp-${b.id}`}>{t.split}</label><select className="input" id={`sp-${b.id}`} name="afterShot">{list.slice(0, -1).map((s) => <option key={s.no} value={s.no}>{s.no}</option>)}</select></div>
                          <button className="btn ghost" type="submit">{t.doSplit}</button>
                        </form>
                      )}
                      {next && <form action={merge.bind(null, b.id, next.id)}><button className="btn ghost" type="submit">{t.mergeNext}</button></form>}
                    </div>
                  </details>

                  {ready ? (
                    <div style={{ display: 'grid', gap: 8 }}>
                      <div className="note">{t.platformPrompt}</div>
                      <div className="promptbox" style={{ whiteSpace: 'pre-wrap' }}>{b.prompt || b.plan.prompt}</div>
                      <GenerateButton locale={lang} attempts={1}
                        input={{ projectId, blockId: b.id, model: model.id, prompt: b.prompt || b.plan.prompt, resolution: b.quality === 'draft' ? pick(model.resolutions, ['480p', '720p']) : pick(model.resolutions, ['1080p', '720p']), aspectRatio: pick(model.aspectRatios, ['16:9']), duration: b.generation_duration, references: refs }}
                        labels={{ quote: g.clip, quoting: g.quoting, max: g.maxClip, confirm: g.confirm, cancel: g.cancel, started: g.started, error: g.error, unknown: dict.production.priceUnknown }} />
                    </div>
                  ) : models.length > 0 && <p className="note">{t.notSetup}</p>}

                  <div style={{ display: 'grid', gap: 12 }}>
                    <div className="note">{t.clips}</div>
                    <UploadDrop kind="clip" target={{ blockId: b.id }} labels={upLabels} />
                    {clips.map((x, i) => (
                      <div className="att" key={x.id}>
                        {x.signedUrl ? <video src={x.signedUrl} controls preload="metadata" style={{ width: '100%', borderRadius: 10 }}></video> : <div className="ph"></div>}
                        <div>
                          <h3>{fill(dict.shot.clipTry, { n: clips.length - i })} {x.decision === 'approved' && <span className="chip s-frei">{t.approved}</span>}{x.decision === 'rejected' && <span className="chip s-korrigieren">{t.rejected}</span>}</h3>
                          <p className="note">{df.format(new Date(x.created_at))}</p>
                          <div className="row" style={{ marginTop: 10 }}>
                            {x.decision !== 'approved' && <form action={decide.bind(null, x.id, 'approved')}><button className="btn primary" type="submit">{t.approveClip}</button></form>}
                            {x.decision !== 'rejected' && <form action={decide.bind(null, x.id, 'rejected')}><button className="btn ghost" type="submit">{t.rejectClip}</button></form>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              )
            })}
          </div>
          <aside className="sidepanel">
            <div className="panel sp" style={{ display: 'grid', gap: 12 }}>
              <h3>{t.final}</h3>
              <p className="note">{t.finalLead}</p>
              <form action={finalCut}><button className="btn primary" type="submit">{t.makeFinal}</button></form>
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
