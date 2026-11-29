'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

type Take = { id: string; decision: string | null; createdAt: string }
type Line = { id: string; position: number; shotFrom: number; shotTo: number; text: string; speakerId: string | null; voiceSource: string; running: boolean; failed: boolean; takes: Take[] }
type Draft = { key: string; id?: string; shotFrom: number; shotTo: number; text: string; speakerId: string | null }
type Speaker = { id: string; name: string; voiceName: string | null }
type Quote = { id: string; maximumCredits: number; character_count?: number | null; voice_source?: string | null }
export type NarrationLabels = {
  line: string; text: string; from: string; to: string; speaker: string; noSpeaker: string; noVoice: string; add: string; remove: string
  save: string; saving: string; saved: string; unsaved: string; saveFirst: string
  recordAll: string; record: string; again: string; quoting: string; cost: string; costBuzzy: string; confirm: string; cancel: string; started: string; nothing: string
  running: string; failed: string; noTake: string; take: string; approve: string; approved: string; reject: string; empty: string
  errVoice: string; errSpeaker: string; errAccount: string; errRunning: string; errRange: string; errOther: string
}

const post = async (body: Record<string, unknown>) => {
  const r = await fetch('/api/production', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'failed')
  return data
}
let seq = 0
const draft = (l: Line): Draft => ({ key: l.id, id: l.id, shotFrom: l.shotFrom, shotTo: l.shotTo, text: l.text, speakerId: l.speakerId })
const same = (a: Draft[], b: Line[]) => a.length === b.length && a.every((d, i) => d.id === b[i].id && d.text.trim() === b[i].text && d.shotFrom === b[i].shotFrom && d.shotTo === b[i].shotTo && d.speakerId === b[i].speakerId)

// The narrator's lines for the whole film: edit the text, have it spoken with the figure's voice, listen, approve.
// Nothing is recorded before the cost was shown and confirmed.
export function NarrationPanel({ projectId, lines: fromServer, speakers, shotCount, decide, labels, locale }: {
  projectId: string; lines: Line[]; speakers: Speaker[]; shotCount: number
  decide: (tryId: string, decision: 'approved' | 'rejected') => Promise<void>; labels: NarrationLabels; locale: string
}) {
  const router = useRouter()
  // `lines` is what is stored: the server's list, or the answer of the last save until the page data follows.
  const [lines, setLines] = useState(fromServer)
  const [rows, setRows] = useState<Draft[]>(() => fromServer.map(draft))
  const [seen, setSeen] = useState(fromServer)
  const [save, setSave] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')
  const [quote, setQuote] = useState<{ scope: string; jobs: Quote[] } | null>(null)
  const [busy, setBusy] = useState('')
  const [started, setStarted] = useState<string[]>([])
  const [deciding, setDeciding] = useState('')
  // Fresh server data replaces the drafts only while nothing is being edited.
  if (seen !== fromServer) { if (same(rows, lines)) setRows(fromServer.map(draft)); setLines(fromServer); setSeen(fromServer) }
  const dirty = !same(rows, lines)
  const n = (x: number) => new Intl.NumberFormat(locale).format(x)
  const say = (code: string) => code.includes('voice_missing') ? labels.errVoice : code.includes('speaker_missing') ? labels.errSpeaker : code.includes('narration_account_required') || code.includes('elevenlabs_not_connected') ? labels.errAccount : code.includes('narration_running') ? labels.errRunning : labels.errOther
  const set = (key: string, patch: Partial<Draft>) => { setRows((r) => r.map((x) => x.key === key ? { ...x, ...patch } : x)); setSave('idle') }
  const invalid = rows.some((r) => !r.text.trim() || r.shotFrom < 1 || r.shotTo < r.shotFrom || r.shotTo > shotCount)
  const open = useMemo(() => lines.filter((l) => !l.running && l.takes.every((t) => t.decision !== 'approved')), [lines])
  const price = (jobs: Quote[]) => jobs.every((j) => j.voice_source === 'account')
    ? labels.cost.replace('{z}', n(jobs.reduce((s, j) => s + (j.character_count ?? 0), 0)))
    : labels.costBuzzy.replace('{c}', n(jobs.reduce((s, j) => s + j.maximumCredits, 0)))

  async function store() {
    setSave('busy'); setError('')
    try {
      const stored: Line[] = await post({ action: 'saveNarration', projectId, lines: rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), shotFrom: r.shotFrom, shotTo: r.shotTo, text: r.text.trim(), speakerId: r.speakerId })) })
      setLines(stored); setRows(stored.map(draft)); setSave('done'); router.refresh()
    } catch (e) { setSave('error'); setError(say(e instanceof Error ? e.message : '')) }
  }
  async function ask(scope: string, lineId?: string) {
    setBusy(scope); setError(''); setQuote(null)
    try {
      if (lineId) setQuote({ scope, jobs: [await post({ action: 'quoteNarrationLine', projectId, lineId, model: 'eleven_v4' })] })
      else {
        const all = await post({ action: 'quoteAllNarration', projectId, model: 'eleven_v4' })
        if (all.quotes.length) setQuote({ scope, jobs: all.quotes })
        else setError(all.skipped.length ? say(all.skipped[0].reason) : labels.nothing)
      }
    } catch (e) { setError(say(e instanceof Error ? e.message : '')) }
    setBusy('')
  }
  async function go() {
    if (!quote) return
    const scope = quote.scope
    setBusy(scope)
    try {
      await post({ action: 'startAllNarration', jobs: quote.jobs.map((j) => ({ jobId: j.id, confirmedMaximumCredits: j.maximumCredits })) })
      setStarted((s) => [...s, scope]); setQuote(null); router.refresh()
    } catch (e) { setError(say(e instanceof Error ? e.message : '')) }
    setBusy('')
  }
  const confirm = (scope: string) => quote?.scope === scope && (
    <span className="nr-confirm" role="status">
      <span className="note">{price(quote.jobs)}</span>
      <button type="button" className="btn primary" disabled={busy === scope} onClick={go}>{labels.confirm}</button>
      <button type="button" className="btn ghost" onClick={() => setQuote(null)}>{labels.cancel}</button>
    </span>
  )

  return (
    <div className="nr">
      {rows.length === 0 && <p className="note">{labels.empty}</p>}
      {rows.map((r, i) => {
        const live = lines.find((l) => l.id === r.id)
        const changed = !live || live.text !== r.text.trim() || live.speakerId !== r.speakerId
        const who = speakers.find((s) => s.id === r.speakerId)
        const scope = `line:${r.key}`
        return (
          <div className="nr-row" key={r.key}>
            <div className="nr-no" aria-hidden="true">{i + 1}</div>
            <div className="nr-body">
              <label className="nr-cap" htmlFor={`nr-t-${r.key}`}>{labels.line.replace('{n}', String(i + 1))}</label>
              <textarea id={`nr-t-${r.key}`} className="input nr-text" rows={2} value={r.text} placeholder={labels.text} onChange={(e) => set(r.key, { text: e.target.value })} />
              <div className="nr-meta">
                <label>{labels.from}<input className="input" type="number" min={1} max={shotCount} value={r.shotFrom} onChange={(e) => set(r.key, { shotFrom: Number(e.target.value) })} /></label>
                <label>{labels.to}<input className="input" type="number" min={1} max={shotCount} value={r.shotTo} onChange={(e) => set(r.key, { shotTo: Number(e.target.value) })} /></label>
                <label className="nr-who">{labels.speaker}
                  <select className="input" value={r.speakerId ?? ''} onChange={(e) => set(r.key, { speakerId: e.target.value || null })}>
                    <option value="">{labels.noSpeaker}</option>
                    {speakers.map((s) => <option key={s.id} value={s.id}>{s.name}{s.voiceName ? ` · ${s.voiceName}` : ` · ${labels.noVoice}`}</option>)}
                  </select>
                </label>
                <button type="button" className="btn ghost nr-del" onClick={() => { setRows((x) => x.filter((y) => y.key !== r.key)); setSave('idle') }}>{labels.remove}</button>
              </div>
              {who && !who.voiceName && <p className="note" style={{ color: 'var(--coral)', margin: 0 }}>{labels.errVoice}</p>}
              {live && !changed && (
                <div className="nr-takes">
                  {live.running && <div><p className="note" style={{ margin: 0 }}>{labels.running}</p><div className="progress" aria-hidden="true"><i></i></div></div>}
                  {live.failed && !live.running && <p className="note" style={{ color: 'var(--coral)', margin: 0 }}>{labels.failed}</p>}
                  {!live.running && live.takes.length === 0 && !live.failed && <p className="note" style={{ margin: 0 }}>{labels.noTake}</p>}
                  {live.takes.map((t, k) => (
                    <div className="nr-take" key={t.id}>
                      <span className="note">{labels.take.replace('{n}', String(live.takes.length - k))}</span>
                      <audio controls preload="metadata" src={`/api/takes?id=${t.id}`}></audio>
                      {t.decision === 'approved' ? <span className="chip s-frei">{labels.approved}</span> : (
                        <button type="button" className="btn primary" disabled={deciding === t.id} onClick={async () => { setDeciding(t.id); try { await decide(t.id, 'approved'); router.refresh() } catch (e) { setError(say(e instanceof Error ? e.message : '')) } setDeciding('') }}>{labels.approve}</button>
                      )}
                      {t.decision !== 'approved' && t.decision !== 'rejected' && <button type="button" className="btn ghost" disabled={deciding === t.id} onClick={async () => { setDeciding(t.id); try { await decide(t.id, 'rejected'); router.refresh() } catch (e) { setError(say(e instanceof Error ? e.message : '')) } setDeciding('') }}>{labels.reject}</button>}
                    </div>
                  ))}
                  {!live.running && live.takes.every((t) => t.decision !== 'approved') && (started.includes(scope) ? <span className="note" role="status" style={{ color: 'var(--teal)' }}>✓ {labels.started}</span> : confirm(scope) || (
                    <button type="button" className={live.takes.length ? 'btn ghost' : 'btn primary'} disabled={busy === scope || dirty} onClick={() => ask(scope, live.id)}>{busy === scope ? labels.quoting : live.takes.length ? labels.again : labels.record}</button>
                  ))}
                </div>
              )}
              {(!live || changed) && <p className="note" style={{ margin: 0 }}>{labels.saveFirst}</p>}
            </div>
          </div>
        )
      })}
      <div className="nr-bar">
        <button type="button" className="btn ghost" onClick={() => { const last = rows[rows.length - 1]; const at = Math.min(shotCount, (last?.shotTo ?? 0) + 1); setRows((x) => [...x, { key: `new-${++seq}`, shotFrom: at, shotTo: at, text: '', speakerId: last?.speakerId ?? speakers[0]?.id ?? null }]); setSave('idle') }}>{labels.add}</button>
        <button type="button" className="btn primary" disabled={!dirty || invalid || save === 'busy'} onClick={store}>{save === 'busy' ? labels.saving : labels.save}</button>
        {save === 'done' && !dirty && <span className="note" role="status" style={{ color: 'var(--teal)' }}>✓ {labels.saved}</span>}
        {dirty && <span className="note">{invalid ? labels.errRange.replace('{n}', String(shotCount)) : labels.unsaved}</span>}
      </div>
      {!dirty && open.length > 0 && (
        <div className="nr-bar">
          {started.includes('all') ? <span className="note" role="status" style={{ color: 'var(--teal)' }}>✓ {labels.started}</span> : confirm('all') || (
            <button type="button" className="btn primary" disabled={busy === 'all'} onClick={() => ask('all')}>{busy === 'all' ? labels.quoting : labels.recordAll.replace('{n}', String(open.length))}</button>
          )}
        </div>
      )}
      {error && <p className="note" role="alert" style={{ color: 'var(--coral)' }}>{error}</p>}
    </div>
  )
}
