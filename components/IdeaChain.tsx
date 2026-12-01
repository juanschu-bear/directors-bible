'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ideaFields, type Idea } from '@/lib/inspiration-shared'
import { chainValues, type ChainKnown } from '@/lib/idea-chain'

export type ChainStep = { stage: number; name: string; status: 'approved' | 'draft' | 'open'; runId: string | null; seconds: number | null; prompt: { id: string; placeholders: string[] } | null }
export type ChainLabels = Record<'title' | 'lead' | 'start' | 'resume' | 'stop' | 'stopping' | 'stopped' | 'writing' | 'approving' | 'waiting' | 'done' | 'total' | 'needs' | 'needsIdea' | 'failed' | 'written' | 'images' | 'imagesLead' | 'quoting' | 'imagesMax' | 'imagesUnknown' | 'imagesStart' | 'imagesStarted' | 'imagesNone' | 'imagesOff' | 'imagesFailed' | 'toWorld' | 'tab', string>
type Quote = { id: string; maximumCredits: number; priceKnown?: boolean }
type Phase = 'idle' | 'writing' | 'stopped' | 'needs' | 'failed' | 'written' | 'quoting' | 'quoted' | 'starting' | 'started' | 'none' | 'imagesFailed'

const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/**
 * Writes every step from the idea to the shot plan in one go and approves each as it lands, then asks once for the images of the world.
 * Each step is saved the moment it is written, so a closed tab loses nothing: the page comes back with "continue" and picks up at the open step.
 */
export function IdeaChain({ steps, idea, known, approve, world, labels, locale, lang }: { steps: ChainStep[]; idea: Idea | null; known: ChainKnown; approve: (id: string) => Promise<void>; world: Record<string, unknown> | null; labels: ChainLabels; locale: string; lang: string }) {
  const router = useRouter()
  const allDone = steps.every((s) => s.status === 'approved')
  const [phase, setPhase] = useState<Phase>(allDone ? 'written' : 'idle')
  const [state, setState] = useState<Record<number, 'approved' | 'writing' | 'approving'>>({})
  const [took, setTook] = useState<Record<number, number>>({})
  const [since, setSince] = useState<{ step: number; all: number } | null>(null)
  const [now, setNow] = useState(0)
  const [at, setAt] = useState<number | null>(null)
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [stopping, setStopping] = useState(false)
  const stop = useRef(false), abort = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!since) return
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [since])

  const post = async (body: Record<string, unknown>) => {
    const response = await fetch('/api/production', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!response.ok) throw new Error('request_failed')
    return response.json()
  }

  /** Writes 1 step and hands back its saved run. */
  async function write(stage: number, promptVersionId: string, values: Record<string, string>) {
    abort.current = new AbortController()
    const response = await fetch('/api/stages/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stage, promptVersionId, values }), signal: abort.current.signal })
    if (!response.ok || !response.body) throw new Error('stage_failed')
    const reader = response.body.getReader(), decoder = new TextDecoder()
    let buffer = '', run: { id: string; output: { text?: string; recommendation?: number } } | null = null
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split('\n\n')
      buffer = parts.pop() ?? ''
      for (const part of parts) {
        if (!part.startsWith('data: ')) continue
        const event = JSON.parse(part.slice(6))
        if (event.type === 'complete') run = event.run
        if (event.type === 'error') throw new Error('stage_failed')
      }
    }
    if (!run) throw new Error('stage_failed')
    return run
  }

  async function quoteImages() {
    if (!world) { setPhase('written'); return }
    setPhase('quoting')
    try { const r = await post({ action: 'world', ...world }); setQuotes(r.quotes); setPhase(r.quotes.length ? 'quoted' : 'none') } catch { setPhase('imagesFailed') }
  }

  async function run() {
    stop.current = false; setStopping(false)
    setPhase('writing')
    const began = Date.now(), have: ChainKnown = { ...known }
    try {
      for (const s of steps) {
        if (s.status === 'approved' || state[s.stage] === 'approved') continue
        setAt(s.stage); setSince({ step: Date.now(), all: began })
        const t0 = Date.now()
        let runId = s.status === 'draft' ? s.runId : null
        if (!runId) {
          if (!s.prompt) { setPhase('needs'); return }
          const values = s.stage === 1 ? (idea ? ideaFields(idea, s.prompt.placeholders) : null) : chainValues(s.prompt.placeholders, have)
          if (!values) { setPhase('needs'); return }
          setState((m) => ({ ...m, [s.stage]: 'writing' }))
          const written = await write(s.stage, s.prompt.id, values)
          runId = written.id
          if (s.stage === 1 && written.output.recommendation) have.recommendation = written.output.recommendation
          if (s.stage === 3 && written.output.text) have.script = written.output.text
        }
        setState((m) => ({ ...m, [s.stage]: 'approving' }))
        await approve(runId)
        setState((m) => ({ ...m, [s.stage]: 'approved' }))
        setTook((m) => ({ ...m, [s.stage]: Date.now() - t0 }))
        if (stop.current) { setPhase('stopped'); return }
      }
      setAt(null)
      router.refresh()
      await quoteImages()
    } catch {
      setState((m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v === 'approved')) as typeof m)
      setPhase(stop.current ? 'stopped' : 'failed')
      router.refresh()
    } finally {
      setSince(null)
    }
  }

  const busy = phase === 'writing'
  const status = (s: ChainStep) => state[s.stage] ?? (s.status === 'approved' ? 'approved' : 'open')
  const ms = (s: ChainStep) => took[s.stage] ?? (s.seconds !== null ? s.seconds * 1000 : null)
  const done = steps.filter((s) => status(s) === 'approved').length
  const sum = steps.reduce((n, s) => n + (status(s) === 'approved' ? ms(s) ?? 0 : 0), 0) + (busy && since && at !== null && status(steps[at - 1]) !== 'approved' ? Math.max(0, now - since.step) : 0)
  const total = quotes.reduce((n, q) => n + q.maximumCredits, 0)
  const nf = new Intl.NumberFormat(locale)

  return (
    <section className="chain" aria-label={labels.title} data-phase={phase}>
      <div className="chain-head">
        <div>
          <h2>{labels.title}</h2>
          <p>{labels.lead}</p>
        </div>
        <div className="chain-clock" aria-live="off"><b>{clock(sum)}</b><span>{labels.total} · {done} / {steps.length}</span></div>
      </div>
      <div className="chain-bar" aria-hidden="true"><i style={{ transform: `scaleX(${done / steps.length})` }}></i></div>
      <ol className="chain-steps">
        {steps.map((s) => {
          const st = status(s), live = busy && at === s.stage && st !== 'approved'
          return (
            <li key={s.stage} className={st === 'approved' ? 'ok' : live ? 'live' : undefined}>
              <span className="n">{st === 'approved' ? '✓' : s.stage}</span>
              <span className="t">{s.name}</span>
              <span className="w">{st === 'approved' ? (ms(s) !== null ? clock(ms(s) as number) : labels.done) : live ? `${st === 'approving' ? labels.approving : labels.writing} ${since ? clock(now - since.step) : ''}` : busy ? labels.waiting : ''}</span>
            </li>
          )
        })}
      </ol>
      <div className="chain-foot" role="status">
        {(phase === 'idle' || phase === 'stopped' || phase === 'failed' || phase === 'needs') && !allDone && (
          <>
            {phase === 'stopped' && <p className="note">{labels.stopped}</p>}
            {phase === 'failed' && <p className="chain-warn">{labels.failed}</p>}
            {phase === 'needs' && <p className="chain-warn">{labels.needs.replace('{x}', at ? `${at}. ${steps[at - 1].name}` : '')}</p>}
            {!idea && steps[0].status === 'open' ? <p className="note">{labels.needsIdea}</p>
              : <button type="button" className="btn primary chain-go" onClick={run}>{done > 0 ? labels.resume.replace('{x}', String(steps.find((s) => status(s) !== 'approved')?.stage ?? '')) : labels.start}</button>}
            <p className="note">{labels.tab}</p>
          </>
        )}
        {busy && <button type="button" className="btn ghost" disabled={stopping} onClick={() => { stop.current = true; setStopping(true) }}>{stopping ? labels.stopping : labels.stop}</button>}
        {(phase === 'written' || phase === 'quoting' || phase === 'quoted' || phase === 'starting' || phase === 'started' || phase === 'none' || phase === 'imagesFailed') && (
          <div className="chain-img">
            <h3>{labels.images}</h3>
            {phase === 'written' && (world ? <><p className="note">{labels.imagesLead}</p><button type="button" className="btn primary chain-go" onClick={quoteImages}>{labels.imagesStart}</button></> : <p className="note">{labels.imagesOff}</p>)}
            {phase === 'quoting' && <p className="note">{labels.quoting}</p>}
            {(phase === 'quoted' || phase === 'starting') && (
              <>
                <p>{quotes.some((q) => q.priceKnown === false) ? labels.imagesUnknown.replace('{n}', String(quotes.length)) : labels.imagesMax.replace('{n}', String(quotes.length)).replace('{c}', nf.format(total))}</p>
                <button type="button" className="btn primary chain-go" disabled={phase === 'starting'} onClick={async () => {
                  setPhase('starting')
                  try { for (const q of quotes) await post({ action: 'start', jobId: q.id, confirmedMaximumCredits: q.maximumCredits }); setPhase('started') } catch { setPhase('imagesFailed') }
                }}>{phase === 'starting' ? labels.quoting : labels.imagesStart}</button>
              </>
            )}
            {phase === 'started' && <p><b>{labels.imagesStarted.replace('{n}', String(quotes.length))}</b></p>}
            {phase === 'none' && <p className="note">{labels.imagesNone}</p>}
            {phase === 'imagesFailed' && <p className="chain-warn">{labels.imagesFailed}</p>}
            {(phase === 'started' || phase === 'none') && <a className="btn ghost" href={`/${lang}/world`}>{labels.toWorld}</a>}
          </div>
        )}
      </div>
    </section>
  )
}
