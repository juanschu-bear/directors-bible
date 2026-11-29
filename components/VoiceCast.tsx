'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

type Source = 'account' | 'buzzy'
type Voice = { voiceId: string; name: string; previewUrl: string | null; description?: string; category?: string | null; labels: Record<string, unknown> }
type Speaker = { assetId: string; name: string; voiceId: string | null; voiceName: string | null; previewUrl: string | null; voiceSource: Source; shots: number[] }
type Labels = {
  load: string; loading: string; loadError: string; search: string; choose: string; save: string; saved: string; none: string; current: string; shots: string; count: string
  library: string; libraryNote: string; libraryNoteMine: string
  acctTitle: string; acctLead: string; acctKey: string; acctConnect: string; acctConnecting: string; acctOn: string; acctOff: string; acctOffDone: string; acctTip: string
  srcMine: string; srcBuzzy: string; srcNeed: string; tagMine: string; tagBuzzy: string; empty: string
  errInvalid: string; errQuota: string; errVoice: string; errNot: string; errOther: string
}

class ApiError extends Error { constructor(public code: string) { super(code) } }
const call = async (url: string, body?: Record<string, unknown>) => {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(typeof data?.error === 'string' ? data.error : 'failed')
  return data
}
const tag = (v: Voice) => [v.category, ...['gender', 'age', 'accent', 'language', 'descriptive', 'use_case'].map((k) => v.labels[k])].filter((x): x is string => typeof x === 'string' && x.length > 0).join(', ')

// One fixed voice per speaking figure. Voices come from the user's own ElevenLabs account or from the small Buzzy catalog.
export function VoiceCast({ speakers, labels }: { speakers: Speaker[]; labels: Labels }) {
  const router = useRouter()
  const [account, setAccount] = useState<{ connected: boolean; keyHint: string | null } | null>(null)
  const [source, setSource] = useState<Source | null>(null)
  const [voices, setVoices] = useState<Voice[] | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('busy')
  const [error, setError] = useState<string | null>(null)
  const [key, setKey] = useState('')
  const [linking, setLinking] = useState<'idle' | 'busy' | 'done' | 'off'>('idle')
  const [query, setQuery] = useState('')
  const [pick, setPick] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<string | null>(null)

  const say = (code: string) => code === 'elevenlabs_key_invalid' ? labels.errInvalid : code === 'elevenlabs_quota' ? labels.errQuota : code === 'elevenlabs_voice_unavailable' ? labels.errVoice : code === 'elevenlabs_not_connected' ? labels.errNot : code.startsWith('elevenlabs') ? labels.errOther : labels.loadError
  const load = useCallback(async (src: Source) => {
    try {
      const list = await call(`/api/production?view=voices&provider=elevenlabs&source=${src}`)
      setVoices(list); setState('idle'); setError(null)
    } catch (e) { setVoices(null); setState('error'); setError(e instanceof ApiError ? e.code : 'failed') }
  }, [])
  const choose = (src: Source) => { setSource(src); setVoices(null); setState('busy'); setQuery(''); void load(src) }

  useEffect(() => {
    let live = true
    void (async () => {
      const acct = await call('/api/production?view=voiceAccount').catch(() => ({ connected: false, keyHint: null }))
      if (!live) return
      const src: Source = acct.connected ? 'account' : 'buzzy'
      setAccount(acct); setSource(src)
      await load(src)
    })()
    return () => { live = false }
  }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (voices ?? []).filter((v) => !q || `${v.name} ${v.description ?? ''} ${tag(v)}`.toLowerCase().includes(q))
  }, [voices, query])

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '16px 18px', display: 'grid', gap: 10 }}>
        <strong>{labels.acctTitle}</strong>
        {account?.connected ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <span className="note" style={{ color: 'var(--teal)' }}>{labels.acctOn.replace('{x}', account.keyHint ?? '')}</span>
            <button type="button" className="btn ghost" disabled={linking === 'busy'} onClick={async () => {
              setLinking('busy')
              try { setAccount(await call('/api/production', { action: 'disconnectElevenLabs' })); setLinking('off'); choose('buzzy') } catch { setLinking('idle') }
            }}>{labels.acctOff}</button>
          </div>
        ) : (
          <>
            <p className="note" style={{ margin: 0 }}>{labels.acctLead}</p>
            <form style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }} onSubmit={async (e) => {
              e.preventDefault()
              if (!key.trim()) return
              setLinking('busy'); setError(null)
              try { setAccount(await call('/api/production', { action: 'connectElevenLabs', apiKey: key.trim() })); setKey(''); setLinking('done'); choose('account') }
              catch (x) { setLinking('idle'); setError(x instanceof ApiError ? x.code : 'failed') }
            }}>
              <input className="input" type="password" autoComplete="off" spellCheck={false} aria-label={labels.acctKey} placeholder={labels.acctKey} value={key} onChange={(e) => setKey(e.target.value)} style={{ flex: '1 1 18rem', minWidth: 0 }} />
              <button type="submit" className="btn primary" disabled={linking === 'busy' || !key.trim()}>{linking === 'busy' ? labels.acctConnecting : labels.acctConnect}</button>
            </form>
            <p className="note" style={{ margin: 0 }}>{labels.acctTip}</p>
            {linking === 'off' && <span className="note" role="status">{labels.acctOffDone}</span>}
          </>
        )}
        {error && !voices && state !== 'busy' && account && !account.connected && error.startsWith('elevenlabs') && <p className="note" role="alert" style={{ color: 'var(--coral)', margin: 0 }}>{say(error)}</p>}
      </div>

      <div role="group" aria-label={labels.choose} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(['account', 'buzzy'] as Source[]).map((s) => (
          <button key={s} type="button" className={source === s ? 'btn primary' : 'btn ghost'} aria-pressed={source === s} disabled={s === 'account' && !account?.connected} onClick={() => choose(s)}>
            {s === 'account' ? labels.srcMine : labels.srcBuzzy}
          </button>
        ))}
        {account && !account.connected && <span className="note" style={{ alignSelf: 'center' }}>{labels.srcNeed}</span>}
      </div>

      {state === 'busy' && <p className="note" role="status" style={{ margin: 0 }}>{labels.loading}</p>}
      {state === 'error' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <p className="note" role="alert" style={{ color: 'var(--coral)', margin: 0 }}>{say(error ?? 'failed')}</p>
          {source && <button type="button" className="btn ghost" onClick={() => choose(source)}>{labels.load}</button>}
        </div>
      )}

      {voices && (
        <>
          <div className="field" style={{ maxWidth: '28rem' }}>
            <label htmlFor="voice-search">{labels.search}</label>
            <input className="input" id="voice-search" value={query} onChange={(e) => setQuery(e.target.value)} />
            <span className="note">{labels.count.replace('{n}', String(shown.length)).replace('{m}', String(voices.length))}</span>
          </div>
          <details open={voices.length <= 12} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '12px 16px' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{labels.library.replace('{m}', String(shown.length))}</summary>
            <p className="note" style={{ margin: '8px 0 4px' }}>{source === 'account' ? labels.libraryNoteMine : labels.libraryNote}</p>
            {shown.length === 0 && <p className="note">{labels.empty}</p>}
            <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,19rem),1fr))', marginTop: 10, maxHeight: '34rem', overflowY: 'auto' }}>
              {shown.map((v) => (
                <div key={v.voiceId} style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
                  <strong>{v.name}</strong>
                  {tag(v) && <span className="note">{tag(v)}</span>}
                  {v.description && <span className="note">{v.description}</span>}
                  {v.previewUrl && <audio controls preload="none" src={v.previewUrl} style={{ width: '100%' }}></audio>}
                </div>
              ))}
            </div>
          </details>
        </>
      )}

      {speakers.map((sp) => {
        const value = pick[sp.assetId] ?? (sp.voiceSource === source ? sp.voiceId ?? '' : '')
        const chosen = voices?.find((v) => v.voiceId === value)
        const preview = chosen?.previewUrl ?? (!pick[sp.assetId] ? sp.previewUrl : null)
        return (
          <div key={sp.assetId} style={{ display: 'grid', gap: 8, padding: '14px 0', borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'baseline' }}>
              <strong style={{ fontSize: '1.05rem' }}>{sp.name}</strong>
              <span className="note">{labels.shots.replace('{x}', sp.shots.join(', '))}</span>
              <span className="note" style={sp.voiceName ? { color: 'var(--teal)' } : { color: 'var(--coral)' }}>{sp.voiceName ? `${labels.current.replace('{x}', sp.voiceName)} · ${sp.voiceSource === 'account' ? labels.tagMine : labels.tagBuzzy}` : labels.none}</span>
            </div>
            {voices && source && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <select className="input" style={{ flex: '1 1 18rem', minWidth: 0 }} aria-label={labels.choose} value={value} onChange={(e) => { setPick({ ...pick, [sp.assetId]: e.target.value }); setSaved(null) }}>
                  <option value="" disabled>{labels.choose}</option>
                  {chosen && !shown.includes(chosen) && <option value={chosen.voiceId}>{chosen.name}{tag(chosen) ? ` · ${tag(chosen)}` : ''}</option>}
                  {shown.map((v) => <option key={v.voiceId} value={v.voiceId}>{v.name}{tag(v) ? ` · ${tag(v)}` : ''}</option>)}
                </select>
                <button type="button" className="btn primary" disabled={!chosen || (chosen.voiceId === sp.voiceId && sp.voiceSource === source)} onClick={async () => {
                  if (!chosen) return
                  try { await call('/api/production', { action: 'setAssetVoice', assetId: sp.assetId, voice: { provider: 'elevenlabs', voiceId: chosen.voiceId, name: chosen.name, previewUrl: chosen.previewUrl, source } }); setSaved(sp.assetId); router.refresh() }
                  catch (x) { setState('error'); setError(x instanceof ApiError ? x.code : 'failed') }
                }}>{labels.save}</button>
                {saved === sp.assetId && <span className="note" role="status" style={{ color: 'var(--teal)' }}>✓ {labels.saved}</span>}
              </div>
            )}
            {preview && <audio key={preview} controls preload="none" src={preview} style={{ width: '100%', maxWidth: '28rem' }}></audio>}
          </div>
        )
      })}
    </div>
  )
}
