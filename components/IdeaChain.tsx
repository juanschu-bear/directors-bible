'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

export type ChainStep = { stage: number; name: string; status: 'approved' | 'running' | 'draft' | 'open'; seconds: number | null; startedAt: string | null }
export type ChainLabels = Record<'title' | 'lead' | 'start' | 'resume' | 'stop' | 'stopping' | 'stopped' | 'writing' | 'approving' | 'waiting' | 'done' | 'total' | 'needs' | 'needsIdea' | 'failed' | 'startFailed' | 'starting' | 'written' | 'images' | 'imagesLead' | 'quoting' | 'imagesMax' | 'imagesUnknown' | 'imagesStart' | 'imagesStarted' | 'imagesNone' | 'imagesOff' | 'imagesFailed' | 'toWorld' | 'tab', string>
export type ChainView = { status: 'running' | 'stopped' | 'needs' | 'failed' | 'written'; atStage: number | null; stopRequested: boolean } | null
type Quote = { id: string; maximumCredits: number; priceKnown?: boolean }
type Images = 'idle' | 'quoting' | 'quoted' | 'starting' | 'started' | 'none' | 'failed'

const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/**
 * The run in one go, as the film maker sees it: every step from the idea to the shot plan is written and approved on the server,
 * so this surface only starts it, shows where it stands and how long each step took, and can ask it to stop. Closing the page changes nothing.
 * When everything is written it asks once for the images of the world.
 */
export function IdeaChain({ steps, chain, ideaRef, hasIdea, world, labels, locale, lang }: { steps: ChainStep[]; chain: ChainView; ideaRef: string | null; hasIdea: boolean; world: Record<string, unknown> | null; labels: ChainLabels; locale: string; lang: string }) {
  const router = useRouter()
  const allDone = steps.every((s) => s.status === 'approved')
  const [pressed, setPressed] = useState<'start' | 'stop' | null>(null)
  const [startFailed, setStartFailed] = useState(false)
  const [now, setNow] = useState(0)
  const [images, setImages] = useState<Images>('idle')
  const [quotes, setQuotes] = useState<Quote[]>([])
  const running = chain?.status === 'running' && !allDone

  // While the server writes, the clock ticks here and the page re-reads where the run stands.
  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    tick()
    const clockId = setInterval(tick, 1000), readId = setInterval(() => router.refresh(), 4000)
    return () => { clearInterval(clockId); clearInterval(readId) }
  }, [running, router])

  const post = async (body: Record<string, unknown>) => {
    const response = await fetch('/api/production', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!response.ok) throw new Error('request_failed')
    return response.json()
  }

  async function command(action: 'start' | 'stop') {
    setPressed(action); setStartFailed(false)
    try {
      const response = await fetch('/api/chain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...(action === 'start' && ideaRef ? { idea: ideaRef } : {}) }) })
      if (!response.ok) throw new Error('request_failed')
      router.refresh()
    } catch { if (action === 'start') setStartFailed(true); setPressed(null) }
  }
  // The pressed state of a button ends when the page shows what the press did.
  const status = chain?.status ?? null
  const [seen, setSeen] = useState(status)
  if (seen !== status) { setSeen(status); setPressed(null) }

  async function quoteImages() {
    setImages('quoting')
    try { const r = await post({ action: 'world', ...world }); setQuotes(r.quotes); setImages(r.quotes.length ? 'quoted' : 'none') } catch { setImages('failed') }
  }

  const live = (s: ChainStep) => running && s.status !== 'approved' && (s.status === 'running' || chain?.atStage === s.stage)
  const liveMs = (s: ChainStep) => (s.startedAt && now ? Math.max(0, now - new Date(s.startedAt).getTime()) : 0)
  const done = steps.filter((s) => s.status === 'approved').length
  const sum = steps.reduce((n, s) => n + (s.status === 'approved' ? (s.seconds ?? 0) * 1000 : live(s) ? liveMs(s) : 0), 0)
  const total = quotes.reduce((n, q) => n + q.maximumCredits, 0)
  const next = steps.find((s) => s.status !== 'approved')?.stage
  const stopping = running && (chain?.stopRequested || pressed === 'stop')
  const nf = new Intl.NumberFormat(locale)

  return (
    <section className="chain" aria-label={labels.title} data-running={running || undefined}>
      <div className="chain-head">
        <div>
          <h2>{labels.title}</h2>
          <p>{labels.lead}</p>
        </div>
        <div className="chain-clock" aria-live="off"><b>{clock(sum)}</b><span>{labels.total} · {done} / {steps.length}</span></div>
      </div>
      <div className="chain-bar" aria-hidden="true"><i style={{ transform: `scaleX(${done / steps.length})` }}></i></div>
      <ol className="chain-steps">
        {steps.map((s) => (
          <li key={s.stage} className={s.status === 'approved' ? 'ok' : live(s) ? 'live' : undefined}>
            <span className="n">{s.status === 'approved' ? '✓' : s.stage}</span>
            <span className="t">{s.name}</span>
            <span className="w">{s.status === 'approved' ? (s.seconds !== null ? clock(s.seconds * 1000) : labels.done) : live(s) ? `${s.status === 'draft' ? labels.approving : labels.writing} ${s.startedAt && now ? clock(liveMs(s)) : ''}` : running ? labels.waiting : ''}</span>
          </li>
        ))}
      </ol>
      <div className="chain-foot" role="status">
        {!allDone && !running && (
          <>
            {status === 'stopped' && <p className="note">{labels.stopped}</p>}
            {status === 'failed' && <p className="chain-warn">{labels.failed}</p>}
            {status === 'needs' && <p className="chain-warn">{labels.needs.replace('{x}', chain?.atStage ? `${chain.atStage}. ${steps[chain.atStage - 1].name}` : '')}</p>}
            {startFailed && <p className="chain-warn">{labels.startFailed}</p>}
            {!hasIdea && steps[0].status !== 'approved' ? <p className="note">{labels.needsIdea}</p>
              : <button type="button" className="btn primary chain-go" disabled={pressed === 'start'} onClick={() => command('start')}>{pressed === 'start' ? labels.starting : done > 0 ? labels.resume.replace('{x}', String(next ?? '')) : labels.start}</button>}
            <p className="note">{labels.tab}</p>
          </>
        )}
        {running && (
          <>
            <button type="button" className="btn ghost" disabled={stopping} onClick={() => command('stop')}>{stopping ? labels.stopping : labels.stop}</button>
            <p className="note">{labels.tab}</p>
          </>
        )}
        {allDone && (
          <div className="chain-img">
            <h3>{labels.images}</h3>
            {images === 'idle' && (world ? <><p className="note">{labels.imagesLead}</p><button type="button" className="btn primary chain-go" onClick={quoteImages}>{labels.imagesStart}</button></> : <p className="note">{labels.imagesOff}</p>)}
            {images === 'quoting' && <p className="note">{labels.quoting}</p>}
            {(images === 'quoted' || images === 'starting') && (
              <>
                <p>{quotes.some((q) => q.priceKnown === false) ? labels.imagesUnknown.replace('{n}', String(quotes.length)) : labels.imagesMax.replace('{n}', String(quotes.length)).replace('{c}', nf.format(total))}</p>
                <button type="button" className="btn primary chain-go" disabled={images === 'starting'} onClick={async () => {
                  setImages('starting')
                  try { for (const q of quotes) await post({ action: 'start', jobId: q.id, confirmedMaximumCredits: q.maximumCredits }); setImages('started') } catch { setImages('failed') }
                }}>{images === 'starting' ? labels.quoting : labels.imagesStart}</button>
              </>
            )}
            {images === 'started' && <p><b>{labels.imagesStarted.replace('{n}', String(quotes.length))}</b></p>}
            {images === 'none' && <p className="note">{labels.imagesNone}</p>}
            {images === 'failed' && <p className="chain-warn">{labels.imagesFailed}</p>}
            {(images === 'started' || images === 'none') && <a className="btn ghost" href={`/${lang}/world`}>{labels.toWorld}</a>}
          </div>
        )}
      </div>
    </section>
  )
}
