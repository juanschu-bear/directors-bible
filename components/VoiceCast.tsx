'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

type Voice = { voiceId: string; name: string; previewUrl: string | null; description?: string; labels: Record<string, unknown> }
type Speaker = { assetId: string; name: string; voiceId: string | null; voiceName: string | null; previewUrl: string | null; shots: number[] }
type Labels = { load: string; loading: string; loadError: string; search: string; choose: string; save: string; saved: string; none: string; current: string; shots: string; count: string; library: string; libraryNote: string }

const post = async (body: Record<string, unknown>) => {
  const r = await fetch('/api/production', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error('request_failed')
  return r.json()
}
const tag = (v: Voice) => ['gender', 'age', 'accent', 'language', 'descriptive', 'use_case'].map((k) => v.labels[k]).filter((x): x is string => typeof x === 'string' && x.length > 0).join(', ')

// One fixed voice per speaking figure. The list loads by itself when the page opens, so it is still there after a reload.
export function VoiceCast({ speakers, labels }: { speakers: Speaker[]; labels: Labels }) {
  const router = useRouter()
  const [voices, setVoices] = useState<Voice[] | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const [query, setQuery] = useState('')
  const [pick, setPick] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<string | null>(null)
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (voices ?? []).filter((v) => !q || `${v.name} ${tag(v)}`.toLowerCase().includes(q))
  }, [voices, query])
  const load = async () => {
    setState('busy')
    try {
      const r = await fetch('/api/production?view=voices&provider=elevenlabs')
      if (!r.ok) throw new Error('failed')
      setVoices(await r.json()); setState('idle')
    } catch { setState('error') }
  }
  useEffect(() => { void load() }, [])
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {!voices && <button type="button" className="btn primary" style={{ justifySelf: 'start' }} disabled={state === 'busy'} onClick={load}>{state === 'busy' ? labels.loading : labels.load}</button>}
      {voices && (
        <details open style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '12px 16px' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{labels.library.replace('{m}', String(voices.length))}</summary>
          <p className="note" style={{ margin: '8px 0 4px' }}>{labels.libraryNote}</p>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,19rem),1fr))', marginTop: 10 }}>
            {voices.map((v) => (
              <div key={v.voiceId} style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
                <strong>{v.name}</strong>
                {v.description && <span className="note">{v.description}</span>}
                {v.previewUrl && <audio controls preload="none" src={v.previewUrl} style={{ width: '100%' }}></audio>}
              </div>
            ))}
          </div>
        </details>
      )}
      {state === 'error' && <p className="note" role="alert" style={{ color: 'var(--coral)' }}>{labels.loadError}</p>}
      {voices && (
        <div className="field" style={{ maxWidth: '28rem' }}>
          <label htmlFor="voice-search">{labels.search}</label>
          <input className="input" id="voice-search" value={query} onChange={(e) => setQuery(e.target.value)} />
          <span className="note">{labels.count.replace('{n}', String(shown.length)).replace('{m}', String(voices.length))}</span>
        </div>
      )}
      {speakers.map((sp) => {
        const chosen = voices?.find((v) => v.voiceId === (pick[sp.assetId] ?? sp.voiceId ?? ''))
        const preview = chosen?.previewUrl ?? (!pick[sp.assetId] ? sp.previewUrl : null)
        return (
          <div key={sp.assetId} style={{ display: 'grid', gap: 8, padding: '14px 0', borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'baseline' }}>
              <strong style={{ fontSize: '1.05rem' }}>{sp.name}</strong>
              <span className="note">{labels.shots.replace('{x}', sp.shots.join(', '))}</span>
              <span className="note" style={sp.voiceName ? { color: 'var(--teal)' } : { color: 'var(--coral)' }}>{sp.voiceName ? labels.current.replace('{x}', sp.voiceName) : labels.none}</span>
            </div>
            {voices && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <select className="input" style={{ flex: '1 1 18rem', minWidth: 0 }} aria-label={labels.choose} value={pick[sp.assetId] ?? sp.voiceId ?? ''} onChange={(e) => { setPick({ ...pick, [sp.assetId]: e.target.value }); setSaved(null) }}>
                  <option value="" disabled>{labels.choose}</option>
                  {chosen && !shown.includes(chosen) && <option value={chosen.voiceId}>{chosen.name}{tag(chosen) ? ` · ${tag(chosen)}` : ''}</option>}
                  {shown.map((v) => <option key={v.voiceId} value={v.voiceId}>{v.name}{tag(v) ? ` · ${tag(v)}` : ''}</option>)}
                </select>
                <button type="button" className="btn primary" disabled={!chosen || chosen.voiceId === sp.voiceId} onClick={async () => {
                  if (!chosen) return
                  try { await post({ action: 'setAssetVoice', assetId: sp.assetId, voice: { provider: 'elevenlabs', voiceId: chosen.voiceId, name: chosen.name, previewUrl: chosen.previewUrl } }); setSaved(sp.assetId); router.refresh() } catch { setState('error') }
                }}>{labels.save}</button>
                {saved === sp.assetId && <span className="note" role="status">{labels.saved}</span>}
              </div>
            )}
            {preview && <audio key={preview} controls preload="none" src={preview} style={{ width: '100%', maxWidth: '28rem' }}></audio>}
          </div>
        )
      })}
    </div>
  )
}
