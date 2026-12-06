'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { BrandMark } from './BrandMark'
import { uploadClip } from '@/lib/gallery-client'
import { CAPTION_STYLES, type CaptionStyle } from '@/lib/series/captions'
import { groupsOf, MAX_OUTPUTS, MAX_VIDEOS, outputsOf, videoCount, type Lang, type OrderSpec } from '@/lib/orders/shared'
import type { OrderView } from '@/lib/orders/data'
import type de from '@/app/[lang]/dictionaries/de.json'

type T = typeof de.order
type Names = Record<string, string>
type Item = { key: string; name: string; thumb: string | null; state: 'up' | 'ok' | 'fail'; clipId: string | null; file: File; why?: string }
type Picked = { id: string; name: string; folder: string; duration: number; thumb: string | null }
type Step = 'what' | 'understood' | 'running' | 'done' | 'failed'
const KEY = 'dos-order'
const v = (o: Record<string, string>) => o as CSSProperties
const fill = (s: string, x: Record<string, string | number>) => Object.entries(x).reduce((a, [k, val]) => a.replace(`{${k}}`, String(val)), s)
const keep = { get: () => { try { return localStorage.getItem(KEY) } catch { return null } }, set: (id: string | null) => { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY) } catch { /* private mode */ } } }

const I = {
  minus: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M3 8h10" /></svg>,
  plus: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M8 3v10M3 8h10" /></svg>,
  x: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>,
  mic: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="5.5" y="1.5" width="5" height="8.5" rx="2.5" /><path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" /></svg>,
  stop: <svg viewBox="0 0 16 16" fill="currentColor"><rect x="4" y="4" width="8" height="8" rx="2" /></svg>,
  check: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>,
  spark: <svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1l1.6 4.4L14 7l-4.4 1.6L8 13l-1.6-4.4L2 7l4.4-1.6z" /></svg>,
  go: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3l6 5-6 5" /></svg>,
  up: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 12V3M4 6.5L8 3l4 3.5" /></svg>,
  fail: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 5l6 6M11 5l-6 6" /></svg>,
}

async function call<R>(url: string, init?: RequestInit): Promise<R> {
  const r = await fetch(url, init)
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(json.error ?? 'request_failed')
  return json as R
}
const posts = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/**
 * The order window. 1 way in for every job: drop videos or pick them from the material, say or type what should become of them,
 * check what the system understood, and 1 tap starts the director in the cloud. The window can close while the order runs; the button shows it is still running.
 */
export function OrderDock({ lang, projectId, t, styleNames }: { lang: Lang; projectId: string; t: T; styleNames: Names }) {
  const [open, setOpen] = useState(false)
  const router = useRouter(), pathname = usePathname()
  const [barGone, setBarGone] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [step, setStep] = useState<Step>('what')
  const [items, setItems] = useState<Item[]>([])
  const [picked, setPicked] = useState<Picked[]>([])
  const [wish, setWish] = useState('')
  const [order, setOrder] = useState<OrderView | null>(null)
  const [spec, setSpec] = useState<OrderSpec | null>(null)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState<'' | 'understand' | 'start' | 'voice'>('')
  const [error, setError] = useState('')
  const [rec, setRec] = useState(false)
  const [shelf, setShelf] = useState(false)
  const [library, setLibrary] = useState<{ clips: Picked[]; music: { id: string; name: string }[] } | null>(null)
  const [choosing, setChoosing] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const say = (code: string) => (t.errors as Record<string, string>)[code] ?? t.errors.request_failed

  useEffect(() => setMounted(true), [])
  // An order that was running when the page changed comes back to the button.
  useEffect(() => {
    const id = keep.get()
    if (!id) return
    call<OrderView>(`/api/orders/${id}`).then((o) => { if (o.status === 'running' || o.status === 'done') { setOrder(o); setStep(o.status === 'done' ? 'done' : 'running') } else keep.set(null) }).catch(() => keep.set(null))
  }, [])
  const loadLibrary = useCallback(() => { if (!library) call<{ clips: Picked[]; music: { id: string; name: string }[] }>(`/api/orders/context?projectId=${projectId}`).then(setLibrary).catch(() => setLibrary({ clips: [], music: [] })) }, [library, projectId])
  useEffect(() => { if (open) loadLibrary() }, [open, loadLibrary])
  useEffect(() => { document.documentElement.style.overflow = open ? 'hidden' : ''; return () => { document.documentElement.style.overflow = '' } }, [open])
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [open])

  // While the order runs, the window asks every few seconds how far it is.
  useEffect(() => {
    if (step !== 'running' || !order) return
    const tick = setInterval(() => {
      call<OrderView>(`/api/orders/${order.id}`).then((o) => {
        setOrder(o)
        if (o.status === 'done') setStep('done')
        if (o.status === 'failed') { setStep('failed'); setError(o.error ?? 'render_failed'); keep.set(null) }
      }).catch(() => {})
    }, 3000)
    return () => clearInterval(tick)
  }, [step, order])

  const addFiles = (files: FileList | File[]) => {
    for (const f of Array.from(files).filter((x) => x.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(x.name))) {
      const key = crypto.randomUUID()
      setItems((list) => [...list, { key, name: f.name.replace(/\.[^.]+$/, ''), thumb: null, state: 'up', clipId: null, file: f }])
      // A frame of the video as its picture, taken right in the browser.
      const url = URL.createObjectURL(f), video = document.createElement('video')
      video.muted = true; video.preload = 'metadata'; video.src = url
      video.onloadeddata = () => { video.currentTime = Math.min(1, (video.duration || 2) / 3) }
      video.onseeked = () => { const c = document.createElement('canvas'); c.width = 480; c.height = Math.round((480 * video.videoHeight) / Math.max(1, video.videoWidth)); c.getContext('2d')?.drawImage(video, 0, 0, c.width, c.height); const thumb = c.toDataURL('image/jpeg', 0.7); setItems((list) => list.map((x) => (x.key === key ? { ...x, thumb } : x))); URL.revokeObjectURL(url) }
      send(key, f)
    }
  }
  // The reason travels with the clip, so the tile can say why it didn't arrive.
  const send = (key: string, f: File) => {
    setItems((list) => list.map((x) => (x.key === key ? { ...x, state: 'up', why: undefined } : x)))
    uploadClip(f, projectId, t.folder).then((clipId) => setItems((list) => list.map((x) => (x.key === key ? { ...x, state: 'ok', clipId } : x)))).catch((e: Error) => setItems((list) => list.map((x) => (x.key === key ? { ...x, state: 'fail', why: e.message } : x))))
  }
  const gb = (n: number) => { const big = n >= 1024 ** 3; return `${new Intl.NumberFormat(lang, { maximumFractionDigits: big ? 1 : 0 }).format(n / 1024 ** (big ? 3 : 2))} ${big ? 'GB' : 'MB'}` }
  const whyOf = (x: Item) => x.why === 'file_too_large' ? fill(t.tooBig, { size: gb(x.file.size) }) : x.why === 'storage_too_large' ? t.storageTooBig : x.why === 'unreadable_video' ? t.unreadable : x.why === 'storage_upload_failed' ? t.broke : t.uploadFailed
  const clipIds = [...items.filter((x) => x.state === 'ok' && x.clipId).map((x) => x.clipId!), ...picked.map((p) => p.id)]
  const uploading = items.some((x) => x.state === 'up')
  const material = [...items.map((x) => ({ key: x.key, name: x.name, thumb: x.thumb, state: x.state, why: x.state === 'fail' ? whyOf(x) : '', again: x.state === 'fail' && x.why !== 'file_too_large' && x.why !== 'unreadable_video' ? () => send(x.key, x.file) : null })), ...picked.map((p) => ({ key: p.id, name: p.name, thumb: p.thumb, state: 'picked' as const, why: '', again: null }))]
  const stuck = !clipIds.length && !uploading && items.some((x) => x.state === 'fail')

  async function voice() {
    if (rec) { recorder.current?.stop(); return }
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const type = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : ''
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      const chunks: Blob[] = []
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      r.onstop = async () => {
        stream.getTracks().forEach((x) => x.stop()); setRec(false); setBusy('voice')
        try {
          const blob = new Blob(chunks, { type: r.mimeType || type || 'audio/webm' })
          const out = await call<{ text: string }>('/api/orders/voice', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob })
          if (out.text) setWish((w) => (w ? `${w} ${out.text}` : out.text))
        } catch (e) { setError(e instanceof Error ? e.message : 'request_failed') } finally { setBusy('') }
      }
      recorder.current = r; r.start(); setRec(true)
      // A wish is a few sentences; after a minute the recording stops on its own.
      setTimeout(() => { if (r.state === 'recording') r.stop() }, 60000)
    } catch { setError('mic_denied') }
  }

  async function understand() {
    setBusy('understand'); setError('')
    try {
      const o = await call<OrderView>('/api/orders/understand', posts({ projectId, clipIds, wish, lang }))
      setOrder(o); setSpec(o.spec); setTouched(false); setShelf(false); setStep('understood')
    } catch (e) { setError(e instanceof Error ? e.message : 'request_failed') } finally { setBusy('') }
  }
  async function go() {
    if (!order || !spec) return
    setBusy('start'); setError('')
    try {
      const o = await call<OrderView>(`/api/orders/${order.id}/start`, posts({ spec }))
      setOrder(o)
      if (o.status === 'failed') { setStep('failed'); setError(o.error ?? 'dispatch_failed') } else {
        keep.set(o.id); setStep(o.status === 'done' ? 'done' : 'running'); setBarGone(false)
        // A cut is watched where it happens: the window closes and the big cutting table opens.
        if (o.cutSessionId) { setOpen(false); router.push(`/${lang}/cut/${o.cutSessionId}`) }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'request_failed') } finally { setBusy('') }
  }
  function reset() { setStep('what'); setItems([]); setPicked([]); setWish(''); setOrder(null); setSpec(null); setError(''); keep.set(null) }
  const edit = (patch: Partial<OrderSpec>) => { setSpec((s) => (s ? { ...s, ...patch } : s)); setTouched(true) }

  const names = order?.clips.map((c) => c.name) ?? []
  const preview = useMemo(() => (spec && order ? outputsOf(spec, names, lang, styleNames) : []), [spec, order, names.join('|'), lang, styleNames]) // eslint-disable-line react-hooks/exhaustive-deps
  const running = order && (step === 'running' || (step === 'done' && order.status === 'done'))

  const button = (cls: string) => (
    <button type="button" className={cls} onClick={() => setOpen(true)} aria-haspopup="dialog">
      <i>{I.plus}</i>{t.new}{running && step === 'running' && <em className="os-live">{t.running}</em>}
    </button>
  )
  const chip = (label: ReactNode, on: boolean, onClick: () => void, o: { disabled?: boolean; extra?: ReactNode } = {}) => (
    <button type="button" className={`os-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick} disabled={o.disabled}>{on && I.check}{label}{o.extra}</button>
  )
  const stepper = (value: number, min: number, max: number, set: (n: number) => void) => (
    <div className="os-num" role="group" aria-label={t.rows.videos}>
      <button type="button" aria-label={t.fewer} disabled={value <= min} onClick={() => set(Math.max(min, value - 1))}>{I.minus}</button>
      <output aria-live="polite"><b key={value}>{value}</b><span>{value === 1 ? t.videoWord1 : t.videoWord}</span></output>
      <button type="button" aria-label={t.more} disabled={value >= max} onClick={() => set(Math.min(max, value + 1))}>{I.plus}</button>
    </div>
  )
  const perVideo = spec ? spec.formats.length * Math.max(1, spec.captions.length) * groupsOf(spec, order?.clips.length ?? 1).length : 1
  const maxVideos = Math.max(1, Math.min(MAX_VIDEOS, Math.floor(MAX_OUTPUTS / perVideo)))
  // More formats or styles leave room for fewer videos: the number follows down, never silently up.
  useEffect(() => { if (spec && (spec.videos ?? 1) > maxVideos) setSpec((x) => (x ? { ...x, videos: maxVideos } : x)) }, [maxVideos, spec])
  const stepIndex = step === 'what' ? 0 : step === 'understood' ? 1 : 2

  // While the window is closed, a slim bar keeps the order in sight on every page, with the way to the cutting table.
  const nowCut = order?.outputs.find((x) => x.status === 'rendering')
  const readyN = order?.outputs.filter((x) => x.status === 'ready').length ?? 0
  const watchHref = order?.cutSessionId ? `/${lang}/cut/${order.cutSessionId}` : null
  const liveBar = order && (
    <div className={`os-livebar${step === 'done' ? ' done' : ''}`} role="status">
      <i className="dot" aria-hidden="true" />
      <span className="txt">{step === 'done'
        ? (readyN === 1 ? t.doneTitle1 : fill(t.doneTitle, { n: readyN }))
        : order.stage === 'read' || order.stage === 'wait' ? t.barRead : order.stage === 'plan' ? t.barPlan : nowCut ? fill(t.barCut, { title: nowCut.title }) : t.workTitle}
        {step !== 'done' && order.outputs.length > 0 && <small>{fill(t.barReady, { a: readyN, b: order.outputs.length })}</small>}</span>
      {step === 'done'
        ? <Link className="go" href={`/${lang}/gallery`} onClick={() => { setBarGone(true); reset() }}>{t.toGallery}</Link>
        : watchHref && pathname !== watchHref && <Link className="go" href={watchHref}>{t.barWatch}</Link>}
      <button type="button" className="more" onClick={() => setOpen(true)}>{t.barDetails}</button>
      {step === 'done' && <button type="button" className="x" aria-label={t.close} onClick={() => { setBarGone(true); reset() }}>{I.x}</button>}
    </div>
  )

  const sheet = (
    <div className="os-layer" role="presentation">
      <div className="os-scrim" onClick={() => setOpen(false)} />
      <div className="os-sheet" role="dialog" aria-modal="true" aria-label={t.new}>
        <header className="os-hd">
          <div className="os-ttl"><BrandMark id="bm-order" /><h2>{t.new}</h2></div>
          <ol className="os-steps">{t.steps.map((s, i) => <li key={s} className={i < stepIndex || step === 'done' ? 'ok' : i === stepIndex ? 'on' : undefined}><b>{i < stepIndex || step === 'done' ? I.check : i + 1}</b>{s}</li>)}</ol>
          <button type="button" className="os-x" aria-label={t.close} onClick={() => setOpen(false)}>{I.x}</button>
        </header>

        {step === 'what' && <>
          <div className="os-bd"><div className="os-grid">
            <div>
              {material.length === 0 ? (
                <label className="os-drop empty" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}>
                  <input ref={file} type="file" accept="video/*" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
                  <span className="os-dropicon">{I.up}</span><b>{t.drop}</b><span>{t.dropHint}</span>
                </label>
              ) : (
                <div className={`os-pile n${Math.min(material.length, 4)}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}>
                  {material.slice(0, 4).map((m) => (
                    <div key={m.key} className={`os-drop${m.state === 'fail' ? ' fail' : ''}`} style={v({ '--img': m.thumb ? `url(${JSON.stringify(m.thumb)})` : 'none' })}>
                      <span className={`os-tag ${m.state}`}>{m.state === 'ok' || m.state === 'picked' ? I.check : m.state === 'fail' ? I.fail : <i className="os-spin" />}{m.state === 'ok' ? t.uploaded : m.state === 'picked' ? t.fromLibrary : m.state === 'fail' ? t.uploadFailed : t.uploading}</span>
                      <div className="os-meta"><b>{m.name}</b>{m.again && <button type="button" className="os-again" onClick={m.again}>{I.up}{t.againShort}</button>}{m.why && <span className="os-why">{m.why}</span>}</div>
                      <button type="button" className="os-rm" aria-label={t.remove} onClick={() => { setItems((l) => l.filter((x) => x.key !== m.key)); setPicked((l) => l.filter((x) => x.id !== m.key)) }}>{I.x}</button>
                    </div>
                  ))}
                  {material.length > 4 && <span className="os-more">+{material.length - 4}</span>}
                </div>
              )}
              <div className="os-alt">
                {material.length > 0 && <label className="os-alt-btn"><input type="file" accept="video/*" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />{t.another}</label>}
                <button type="button" className="os-alt-btn" onClick={() => { loadLibrary(); setChoosing(true) }}>{t.fromMaterial}</button>
                {material.length > 1 && <span className="os-count">{fill(t.clipsN, { n: material.length })}</span>}
              </div>
            </div>
            <div className="os-ask"><label className="os-q" htmlFor="os-wish">{t.ask}</label>
              <div className="os-field">
                <textarea id="os-wish" value={wish} onChange={(e) => setWish(e.target.value)} placeholder={t.placeholder} rows={4} maxLength={2000} />
                <button type="button" className={`os-mic${rec ? ' rec' : ''}`} onClick={voice} disabled={busy === 'voice'}><i>{rec ? I.stop : I.mic}</i>{rec ? t.listening : busy === 'voice' ? t.writing : t.speak}</button>
                {rec && <span className="os-wave" aria-hidden="true">{[0.5, 0.9, 0.6, 1, 0.7, 0.4, 0.8, 0.55].map((h, i) => <i key={i} style={v({ '--h': `${Math.round(h * 22)}px`, '--d': `${i * 90}ms` })} />)}</span>}
              </div>
              <div className="os-ideas"><span>{t.ideasLabel}</span>{t.ideas.map((x) => <button type="button" key={x} onClick={() => setWish(x)}>{x}</button>)}</div>
            </div>
          </div></div>
          <footer className="os-ft">
            {error ? <span className="os-note os-err" role="alert">{say(error)}</span> : stuck ? <span className="os-note os-err" role="alert">{t.stuck}</span> : <span className="os-note">{t.note}</span>}
            <button type="button" className="btn primary os-go" onClick={understand} disabled={!clipIds.length || uploading || !!busy}>{busy === 'understand' ? <><i className="os-spin" />{t.understanding}</> : <>{t.understand}{I.go}</>}</button>
          </footer>
        </>}

        {step === 'understood' && order && spec && <>
          <div className="os-bd">
            <div className="os-said"><small>{I.spark}{t.said}</small><p>{spec.summary || order.wish}</p>{touched && <em className="os-changed">{t.changed}</em>}<button type="button" className="os-edit" onClick={() => setStep('what')}>{t.editWish}</button></div>
            <div className="os-rows">
              <div className="os-row" style={v({ '--c': 'var(--coral)' })}><b>{t.rows.target}</b><div className="os-chips">{(['cut', 'series', 'gallery'] as const).map((x) => chip(t.targets[x], spec.target === x, () => edit({ target: x, ...(x === 'series' ? { formats: [spec.formats[0]], captions: spec.captions.length ? spec.captions : [spec.suggestions[0]?.style ?? 'glow'] } : {}) })))}</div></div>
              {spec.target !== 'gallery' && <div className="os-row" style={v({ '--c': 'var(--brass)' })}><b>{spec.target === 'cut' && spec.group === 'each' && order.clips.length > 1 ? t.rows.videosEach : t.rows.videos}</b><div className="os-numrow">
                {spec.target === 'series'
                  ? stepper(spec.count, 1, 30, (n) => edit({ count: n }))
                  : stepper(spec.videos ?? 1, 1, maxVideos, (n) => edit({ videos: n }))}
                {spec.target === 'cut' && (spec.videos ?? 1) >= maxVideos && maxVideos < MAX_VIDEOS && <small className="os-numnote">{t.maxNote}</small>}
              </div></div>}
              {spec.target !== 'gallery' && <div className="os-row" style={v({ '--c': 'var(--slate)' })}><b>{spec.target === 'series' ? t.rows.format : t.rows.formats}</b><div className="os-chips">{(['9:16', '16:9', '1:1'] as const).map((f) => chip(f === '9:16' ? (lang === 'de' ? 'Hoch 9:16' : lang === 'es' ? 'Vertical 9:16' : 'Vertical 9:16') : f === '16:9' ? (lang === 'de' ? 'Quer 16:9' : lang === 'es' ? 'Horizontal 16:9' : 'Landscape 16:9') : (lang === 'de' ? 'Quadrat 1:1' : lang === 'es' ? 'Cuadrado 1:1' : 'Square 1:1'), spec.formats.includes(f), () => {
                if (spec.target === 'series') return edit({ formats: [f] })
                const next = spec.formats.includes(f) ? spec.formats.filter((x) => x !== f) : [...spec.formats, f]
                if (next.length) edit({ formats: next })
              }))}</div></div>}
              {spec.target !== 'gallery' && <div className="os-row" style={v({ '--c': 'var(--slate)' })}><b>{t.rows.length}</b><div className="os-chips">{(spec.target === 'series' ? [60, 30, 15] as const : ['full', 60, 30, 15] as const).map((l) => chip(t.lengths[String(l) as keyof typeof t.lengths], spec.length === l, () => edit({ length: l })))}</div></div>}
              {spec.target === 'cut' && order.clips.length > 1 && <div className="os-row" style={v({ '--c': 'var(--slate)' })}><b>{t.rows.group}</b><div className="os-chips">{(['each', 'together'] as const).map((g) => chip(t.groups[g], spec.group === g, () => edit({ group: g })))}</div></div>}
              {spec.target !== 'gallery' && <div className="os-row" style={v({ '--c': 'var(--teal)' })}><b>{t.rows.captions}</b><div>
                <div className={`os-styles${shelf ? ' open' : ''}`}>
                  {(() => { const first = [...new Set<CaptionStyle>([...spec.suggestions.map((s) => s.style), ...spec.captions])]; return shelf ? [...new Set<CaptionStyle>([...first, ...CAPTION_STYLES])] : first.slice(0, 3) })().map((s) => {
                    const on = spec.captions.includes(s), why = spec.suggestions.find((x) => x.style === s)?.why
                    return (
                      <button type="button" key={s} className={`os-style${on ? ' on' : ''}`} aria-pressed={on} onClick={() => edit({ captions: on ? (spec.target === 'series' && spec.captions.length === 1 ? spec.captions : spec.captions.filter((x) => x !== s)) : [...spec.captions, s].slice(-3) })}>
                        {on && <span className="os-pick">{I.check}</span>}<span className="im" style={v({ '--img': `url(/series/style-${s}.jpg)` })} /><span className="t"><b>{styleNames[s] ?? s}</b>{why && <span>{why}</span>}</span>
                      </button>
                    )
                  })}
                  {!shelf && <button type="button" className="os-style more" onClick={() => setShelf(true)}><span className="mini">{(['marker', 'number', 'type', 'headline'] as const).map((k) => <i key={k} style={v({ '--img': `url(/series/style-${k}.jpg)` })} />)}</span><span className="t"><b>{t.toolbox}</b><span>{t.toolboxHint}</span></span></button>}
                </div>
                <div className="os-chips" style={{ marginTop: 10 }}>{spec.target !== 'series' && chip(t.noCaptions, spec.captions.length === 0, () => edit({ captions: [] }))}{shelf && <button type="button" className="os-chip" onClick={() => setShelf(false)}>{t.toolboxLess}</button>}</div>
              </div></div>}
              {spec.target === 'cut' && <div className="os-row" style={v({ '--c': 'var(--brass)' })}><b>{t.rows.picture}</b><div className="os-chips">
                {chip(t.pictures.pauses, spec.pauses, () => edit({ pauses: !spec.pauses }))}
                {chip(t.pictures.zoom, spec.zoom, () => edit({ zoom: !spec.zoom }))}
                {chip(t.pictures.broll, spec.broll, () => edit({ broll: !spec.broll }))}
                {chip(t.pictures.behind, false, () => {}, { disabled: true, extra: <small>{t.soon}</small> })}
              </div></div>}
              {spec.target !== 'gallery' && <div className="os-row" style={v({ '--c': 'var(--brass)' })}><b>{t.rows.music}</b><div className="os-chips">
                {chip(t.noMusic, !spec.musicId, () => edit({ musicId: null }))}
                {(library?.music ?? []).slice(0, 6).map((m) => <span key={m.id}>{chip(m.name, spec.musicId === m.id, () => edit({ musicId: m.id }))}</span>)}
              </div></div>}
            </div>
          </div>
          <footer className="os-ft">
            {error ? <span className="os-note os-err" role="alert">{say(error)}</span> : <span className="os-sum"><b>{(() => { const n = videoCount(spec, order.clips.length); return n === 1 ? t.sum1 : fill(spec.target === 'series' ? t.sumSeries : spec.target === 'gallery' ? t.sumGallery : t.sum, { n }) })()}</b><span>{spec.target === 'cut' && preview.length > videoCount(spec, order.clips.length) ? `${fill(t.sumFiles, { n: preview.length })}, ` : ''}{t.free}</span></span>}
            <button type="button" className="btn ghost" onClick={() => setStep('what')}>{t.back}</button>
            <button type="button" className="btn primary os-go" onClick={go} disabled={!!busy}>{busy === 'start' ? <><i className="os-spin" />{t.starting}</> : <>{t.go}{I.go}</>}</button>
          </footer>
        </>}

        {step === 'running' && order && <Running order={order} t={t} lang={lang} onClose={() => setOpen(false)} />}

        {step === 'done' && order && <>
          <div className="os-bd os-done">
            <h3><i>{I.check}</i>{order.seriesId ? t.doneSeries : order.outputs.filter((o) => o.status === 'ready').length === 1 ? t.doneTitle1 : fill(t.doneTitle, { n: order.outputs.filter((o) => o.status === 'ready').length })}</h3>
            {!order.seriesId && <div className="os-out">{order.outputs.filter((o) => o.status === 'ready').map((o) => (
              <div key={o.key} className={`os-card f-${o.format.replace(':', '-')}`}><div className="v" style={v({ '--img': o.thumb ? `url(${JSON.stringify(o.thumb)})` : 'none' })}>{o.duration ? <em>{Math.floor(o.duration / 60)}:{String(Math.round(o.duration % 60)).padStart(2, '0')}</em> : null}</div><div className="t"><b>{o.title}</b>{o.style && <span>{styleNames[o.style] ?? o.style}</span>}</div></div>
            ))}</div>}
          </div>
          <footer className="os-ft"><span className="os-note">{t.doneNote}</span>
            <button type="button" className="btn ghost" onClick={reset}>{t.again}</button>
            <Link className="btn primary os-go" href={order.seriesId ? `/${lang}/material/series/${order.seriesId}` : `/${lang}/gallery`} onClick={() => { setOpen(false); reset() }}>{order.seriesId ? t.toSeries : t.toGallery}{I.go}</Link>
          </footer>
        </>}

        {step === 'failed' && <>
          <div className="os-bd os-done"><h3><i className="bad">{I.fail}</i>{t.failTitle}</h3><p className="lead">{say(error || order?.error || 'request_failed')}</p></div>
          <footer className="os-ft"><span className="os-note" /><button type="button" className="btn primary os-go" onClick={reset}>{t.retry}{I.go}</button></footer>
        </>}

        {choosing && (
          <div className="os-pick-layer" role="dialog" aria-modal="true" aria-label={t.materialTitle}>
            <div className="os-pick-hd"><h3>{t.materialTitle}</h3><button type="button" className="os-x" aria-label={t.close} onClick={() => setChoosing(false)}>{I.x}</button></div>
            {library && library.clips.length === 0 && <p className="lead">{t.materialEmpty}</p>}
            <div className="os-pick-grid">{(library?.clips ?? []).map((c) => {
              const on = picked.some((p) => p.id === c.id)
              return <button type="button" key={c.id} className={`os-pick-clip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => setPicked((l) => (on ? l.filter((p) => p.id !== c.id) : [...l, c]))}><span className="im" style={v({ '--img': c.thumb ? `url(${JSON.stringify(c.thumb)})` : 'none' })}>{on && <span className="os-pick">{I.check}</span>}</span><b>{c.name}</b><small>{c.folder}</small></button>
            })}</div>
            <div className="os-pick-ft"><button type="button" className="btn primary os-go" onClick={() => setChoosing(false)}>{t.pickDone}{I.go}</button></div>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <>
      {button('os-new')}
      {mounted && createPortal(<>{button('os-new os-fab')}{!open && !barGone && order && (step === 'running' || step === 'done') && liveBar}{open && sheet}</>, document.body)}
    </>
  )
}

/** The directors at work: a small cutting table with the clips' own pictures, and every step of the order ticked off as it happens. */
function Running({ order, t, lang, onClose }: { order: OrderView; t: T; lang: Lang; onClose: () => void }) {
  const read = order.clips.filter((c) => c.read === 'ready').length
  const stage = order.stage
  const after = (s: string) => ['wait', 'read', 'plan', 'render', 'done'].indexOf(stage) > ['wait', 'read', 'plan', 'render', 'done'].indexOf(s)
  const outs = order.outputs
  const total = 2 + Math.max(1, outs.length)
  const doneN = (after('read') ? 1 : 0) + (after('plan') ? 1 : 0) + outs.filter((o) => o.status === 'ready' || o.status === 'failed').length + (order.series ? (order.series.ready / Math.max(1, order.series.total)) : 0)
  const icon = (s: 'ok' | 'now' | 'wait' | 'fail') => <i>{s === 'ok' ? I.check : s === 'fail' ? I.fail : null}</i>
  return <>
    <div className="os-bd"><div className="os-run solo">
      <div><h3>{t.workTitle}</h3><p className="lead">{t.workLead}</p>
        <ol className="os-prog">
          {order.spec.target !== 'gallery' && <li className={after('read') ? 'ok' : 'now'}>{icon(after('read') ? 'ok' : 'now')}{t.stRead}<small>{fill(t.stReadN, { a: read, b: order.clips.length })}</small></li>}
          {order.spec.target === 'cut' && <li className={after('plan') ? 'ok' : stage === 'plan' ? 'now' : undefined}>{icon(after('plan') ? 'ok' : stage === 'plan' ? 'now' : 'wait')}{t.stPlan}</li>}
          {order.spec.target === 'cut' && outs.map((o) => <li key={o.key} className={o.status === 'ready' ? 'ok' : o.status === 'rendering' ? 'now' : o.status === 'failed' ? 'bad' : undefined}>{icon(o.status === 'ready' ? 'ok' : o.status === 'failed' ? 'fail' : o.status === 'rendering' ? 'now' : 'wait')}{o.title}<small>{o.status === 'ready' ? t.stReady : o.status === 'failed' ? t.stFailed : o.status === 'rendering' ? t.stRendering : t.stQueued}</small></li>)}
          {order.spec.target === 'series' && <li className={order.series && order.series.ready === order.series.total && order.series.total > 0 ? 'ok' : 'now'}>{icon('now')}{t.stSeries}{order.series && <small>{fill(t.stReadN, { a: order.series.ready, b: order.series.total })}</small>}</li>}
          {order.spec.target === 'gallery' && <li className="now">{icon('now')}{t.stGallery}</li>}
        </ol>
        <div className="os-bar" style={v({ '--p': `${Math.round((doneN / total) * 100)}%` })}><i /></div></div>
    </div></div>
    <footer className="os-ft"><span className="os-note">{t.landing}</span>
      <button type="button" className="btn ghost" onClick={onClose}>{t.closeWindow}</button>
      {order.cutSessionId && <Link className="btn primary os-go" href={`/${lang}/cut/${order.cutSessionId}`} onClick={onClose}>{t.watch}{I.go}</Link>}
      {order.seriesId && <Link className="btn primary os-go" href={`/${lang}/material/series/${order.seriesId}`} onClick={onClose}>{t.toSeries}{I.go}</Link>}
    </footer>
  </>
}
