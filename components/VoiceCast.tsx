'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

type Source = 'account' | 'buzzy'
type Voice = { voiceId: string; name: string; previewUrl: string | null; description?: string; category?: string | null; labels: Record<string, unknown> }
type Speaker = { assetId: string; name: string; voiceId: string | null; voiceName: string | null; previewUrl: string | null; voiceSource: Source; shots: number[]; lines: string[] }
type Labels = {
  load: string; loading: string; loadError: string; search: string; choose: string; save: string; saved: string; none: string; current: string; shots: string; count: string
  library: string; libraryNote: string; libraryNoteMine: string
  acctTitle: string; acctLead: string; acctKey: string; acctConnect: string; acctConnecting: string; acctOn: string; acctOff: string; acctOffDone: string; acctTip: string
  srcMine: string; srcBuzzy: string; srcNeed: string; tagMine: string; tagBuzzy: string; empty: string
  forWho: string; says: string; give: string; giving: string; given: string; play: string; stop: string; fAll: string; fLang: string; fGender: string; fAge: string; female: string; male: string; young: string; middle: string; old: string; more: string; change: string; pickNow: string; close: string; noLine: string; noLineNote: string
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

const lab = (v: Voice, k: string) => { const x = v.labels[k]; return typeof x === 'string' ? x.trim().toLowerCase().replace(/[-\s]+/g, '_') : '' }
const lang = (v: Voice) => lab(v, 'language').slice(0, 2)
const split = (name: string) => { const m = name.split(/\s+[-–—]\s+/); return { head: m[0].trim(), sub: m.slice(1).join(', ').trim() } }
const uniq = (list: string[]) => [...new Set(list.filter(Boolean))].sort()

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
  const [saved, setSaved] = useState<string | null>(null)
  const firstOpen = speakers.find((x) => x.shots.length > 0 && !x.voiceId)
  const [who, setWho] = useState(firstOpen?.assetId ?? speakers[0]?.assetId ?? '')
  // The picker is long. It only opens for the figure that is being cast and closes again after the choice.
  const [open, setOpen] = useState(!!firstOpen)
  const [fl, setFl] = useState(''), [fg, setFg] = useState(''), [fa, setFa] = useState('')
  const [giving, setGiving] = useState<string | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const [limit, setLimit] = useState(12)
  const audio = useRef<HTMLAudioElement | null>(null)
  const toggle = (v: Voice) => {
    if (!v.previewUrl) return
    if (playing === v.voiceId) { audio.current?.pause(); setPlaying(null); return }
    audio.current?.pause()
    const a = new Audio(v.previewUrl); audio.current = a; a.onended = () => setPlaying(null); a.onerror = () => setPlaying(null)
    setPlaying(v.voiceId); void a.play().catch(() => setPlaying(null))
  }
  useEffect(() => () => { audio.current?.pause() }, [])

  const say = (code: string) => code === 'elevenlabs_key_invalid' ? labels.errInvalid : code === 'elevenlabs_quota' ? labels.errQuota : code === 'elevenlabs_voice_unavailable' ? labels.errVoice : code === 'elevenlabs_not_connected' ? labels.errNot : code.startsWith('elevenlabs') ? labels.errOther : labels.loadError
  // The Buzzy list is slow. A late answer for a source the user has already left must never replace the current list.
  const wanted = useRef<Source | null>(null)
  const load = useCallback(async (src: Source) => {
    wanted.current = src
    try {
      const list = await call(`/api/production?view=voices&provider=elevenlabs&source=${src}`)
      if (wanted.current !== src) return
      setVoices(list); setState('idle'); setError(null)
    } catch (e) { if (wanted.current !== src) return; setVoices(null); setState('error'); setError(e instanceof ApiError ? e.code : 'failed') }
  }, [])
  const choose = (src: Source) => { audio.current?.pause(); setPlaying(null); setSource(src); setVoices(null); setState('busy'); setQuery(''); setFl(''); setFg(''); setFa(''); setLimit(12); void load(src) }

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
    return (voices ?? []).filter((v) => (!q || `${v.name} ${v.description ?? ''} ${tag(v)}`.toLowerCase().includes(q)) && (!fl || lang(v) === fl) && (!fg || lab(v, 'gender') === fg) && (!fa || lab(v, 'age') === fa))
  }, [voices, query, fl, fg, fa])
  const langs = useMemo(() => uniq((voices ?? []).map(lang)), [voices])
  const genders = useMemo(() => uniq((voices ?? []).map((v) => lab(v, 'gender'))), [voices])
  const ages = useMemo(() => uniq((voices ?? []).map((v) => lab(v, 'age'))), [voices])
  const word = (x: string) => ({ female: labels.female, male: labels.male, young: labels.young, middle_aged: labels.middle, old: labels.old } as Record<string, string>)[x] ?? x.replace(/_/g, ' ')
  const active = speakers.find((x) => x.assetId === who) ?? speakers[0]
  const chips = (title: string, values: string[], value: string, set: (x: string) => void, show: (x: string) => string) => values.length > 1 && (
    <div className="vc-row"><span className="vc-cap">{title}</span>
      {['', ...values].map((x) => <button key={x || 'all'} type="button" className="vc-chip" aria-pressed={value === x} onClick={() => { set(x); setLimit(12) }}>{x ? show(x) : labels.fAll}</button>)}
    </div>
  )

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

      {voices && source && active && (
        <>
          <div className="vc-who" role="tablist" aria-label={labels.forWho.replace('{x}', '')}>
            {speakers.map((sp) => (
              <button key={sp.assetId} type="button" role="tab" aria-selected={open && sp.assetId === active.assetId} className="vc-tab" aria-expanded={open && sp.assetId === active.assetId} onClick={() => { if (open && sp.assetId === active.assetId) setOpen(false); else { setWho(sp.assetId); setOpen(true); setLimit(12) } }}>
                <strong>{sp.name}</strong>
                <span>{sp.shots.length ? labels.shots.replace('{x}', sp.shots.join(', ')) : labels.noLine}</span>
                <span className={sp.voiceName ? 'ok' : sp.shots.length ? 'no' : ''}>{sp.voiceName ? `✓ ${split(sp.voiceName).head}` : labels.none}</span>
                <span className="vc-act">{open && sp.assetId === active.assetId ? labels.close : sp.voiceName ? labels.change : labels.pickNow}</span>
              </button>
            ))}
          </div>

          {!open && saved && <span className="note" role="status" style={{ color: 'var(--teal)' }}>✓ {labels.saved}</span>}
          {open && <div className="vc-stage">
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}><h4 style={{ margin: 0, fontSize: '1.15rem' }}>{labels.forWho.replace('{x}', active.name)}</h4><button type="button" className="btn ghost" onClick={() => setOpen(false)}>{labels.close}</button></div>
            {active.lines.map((l) => <p key={l} className="vc-line"><span>{labels.says}</span> {l}</p>)}
            {active.lines.length === 0 && <p className="note" style={{ margin: 0 }}>{labels.noLineNote}</p>}
            {active.voiceName && <p className="note" style={{ margin: 0, color: 'var(--teal)' }}>{labels.current.replace('{x}', active.voiceName)} · {active.voiceSource === 'account' ? labels.tagMine : labels.tagBuzzy}</p>}

            <div className="vc-filters">
              <input className="input" aria-label={labels.search} placeholder={labels.search} value={query} onChange={(e) => { setQuery(e.target.value); setLimit(12) }} style={{ maxWidth: '26rem' }} />
              {chips(labels.fLang, langs, fl, setFl, (x) => x.toUpperCase())}
              {chips(labels.fGender, genders, fg, setFg, word)}
              {chips(labels.fAge, ages, fa, setFa, word)}
              <span className="note">{labels.count.replace('{n}', String(shown.length)).replace('{m}', String(voices.length))}</span>
            </div>

            {shown.length === 0 && <p className="note">{labels.empty}</p>}
            <div className="vc-grid">
              {shown.slice(0, limit).map((v) => {
                const n = split(v.name), mine = active.voiceId === v.voiceId && active.voiceSource === source
                const bits = ([['lang', lang(v).toUpperCase()], ['gender', word(lab(v, 'gender'))], ['age', word(lab(v, 'age'))], ['accent', lab(v, 'accent').replace(/_/g, ' ')], ['tone', lab(v, 'descriptive').replace(/_/g, ' ')], ['use', lab(v, 'use_case').replace(/_/g, ' ')]] as [string, string][]).filter((b) => b[1])
                return (
                  <div key={v.voiceId} className={mine ? 'vc-card on' : 'vc-card'}>
                    <button type="button" className="vc-play" disabled={!v.previewUrl} aria-pressed={playing === v.voiceId} aria-label={`${playing === v.voiceId ? labels.stop : labels.play}: ${n.head}`} onClick={() => toggle(v)}>{playing === v.voiceId ? '❚❚' : '▶'}</button>
                    <div className="vc-text">
                      <strong>{n.head}</strong>
                      {n.sub && <span className="vc-sub">{n.sub}</span>}
                    </div>
                    <div className="vc-tags">{bits.map(([k, x]) => <span key={k} className={`vc-tag t-${k}`}>{x}</span>)}</div>
                    {v.description && <p className="vc-desc">{v.description}</p>}
                    <button type="button" className={mine ? 'btn ghost vc-give' : 'btn primary vc-give'} disabled={mine || giving === v.voiceId} onClick={async () => {
                      setGiving(v.voiceId)
                      try { await call('/api/production', { action: 'setAssetVoice', assetId: active.assetId, voice: { provider: 'elevenlabs', voiceId: v.voiceId, name: v.name, previewUrl: v.previewUrl, source } }); setSaved(active.assetId); audio.current?.pause(); setPlaying(null); setOpen(false); router.refresh() }
                      catch (x) { setState('error'); setError(x instanceof ApiError ? x.code : 'failed') }
                      setGiving(null)
                    }}>{mine ? `✓ ${labels.given}` : giving === v.voiceId ? labels.giving : labels.give}</button>
                  </div>
                )
              })}
            </div>
            {shown.length > limit && <button type="button" className="btn ghost" style={{ justifySelf: 'start' }} onClick={() => setLimit(limit + 24)}>{labels.more.replace('{n}', String(shown.length - limit))}</button>}
          </div>}
        </>
      )}
    </div>
  )
}
