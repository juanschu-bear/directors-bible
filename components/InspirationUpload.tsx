'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { clock, estimateCost, money, sheetPlan, SHEET_BYTES, VIDEO_LIMIT, VIDEO_TYPES, type Prices } from '@/lib/inspiration-shared'

export type InspirationLabels = {
  drop: string; dropNow: string; choose: string; liked: string; likedHint: string; voice: string; voiceHint: string
  note: string; reading: string; uploading: string; listening: string; thinking: string; done: string; errRead: string; errFailed: string; errBig: string; errKept: string; errOffline: string; runsOn: string; again: string
  sound: string; soundOff: string; noSound: string
  cutTitle: string; cutHint: string; setStart: string; setEnd: string; whole: string; range: string; end: string; cost: string; costSound: string; go: string; other: string
}
type Link = { path: string; token: string }

/** Pulls still frames out of the video inside the browser and lays them on contact sheets, each frame with its time, about 1 frame per second. */
async function contactSheets(file: File, from: number, to: number | null, onStep: (done: number, of: number) => void) {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url
  try {
    await new Promise<void>((ok, no) => { video.onloadedmetadata = () => ok(); video.onerror = () => no(new Error('unreadable_video')) })
    const { duration, videoWidth: w, videoHeight: h } = video
    if (!duration || !w || !h || !Number.isFinite(duration)) throw new Error('unreadable_video')
    const end = Math.min(duration, to ?? duration), start = Math.min(Math.max(0, from), end - 0.5), span = end - start
    const { cols, rows, tileW, tileH, perSheet, count } = sheetPlan(w, h, span)
    const times = Array.from({ length: count }, (_, i) => Math.min(duration - 0.05, start + (i + 0.5) * span / count))
    const sheets: Blob[] = []
    let canvas: HTMLCanvasElement | null = null, ctx: CanvasRenderingContext2D | null = null
    const flush = async () => {
      if (!canvas) return
      for (const q of [0.78, 0.64, 0.5, 0.38]) {
        const blob = await new Promise<Blob | null>((ok) => canvas!.toBlob(ok, 'image/jpeg', q))
        if (blob && blob.size <= SHEET_BYTES) { sheets.push(blob); canvas = null; return }
      }
      throw new Error('sheet_too_large')
    }
    for (const [i, t] of times.entries()) {
      const slot = i % perSheet
      if (slot === 0) {
        await flush()
        canvas = document.createElement('canvas'); canvas.width = cols * tileW; canvas.height = Math.min(rows, Math.ceil((count - i) / cols)) * tileH
        ctx = canvas.getContext('2d'); if (!ctx) throw new Error('unreadable_video')
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      await new Promise<void>((ok, no) => { video.onseeked = () => ok(); video.onerror = () => no(new Error('unreadable_video')); video.currentTime = t })
      const x = (slot % cols) * tileW, y = Math.floor(slot / cols) * tileH
      ctx!.drawImage(video, x, y, tileW, tileH)
      ctx!.font = '600 17px system-ui, sans-serif'; ctx!.fillStyle = 'rgba(0,0,0,.72)'; ctx!.fillRect(x, y, 54, 26); ctx!.fillStyle = '#fff'; ctx!.fillText(clock(t), x + 7, y + 19)
      onStep(i + 1, count)
    }
    await flush()
    return { sheets, duration: Math.round(duration * 100) / 100, frames: count }
  } finally { URL.revokeObjectURL(url) }
}
async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('failed')
  return json
}
/** A video whose frames, and film, are in storage. From here on it only has to be handed over. */
type Uploaded = { id: string; title: string; duration: number; frames: number; sheets: number; stored: boolean; from: number; to: number | null }
/**
 * Hands an uploaded video over for analysis and waits for the result. The same hand-over may be sent again:
 * the server runs 1 analysis per video and tells every further request how that run stands. So a lost connection
 * (a phone that went to sleep while waiting) is answered by asking again, never by uploading again.
 */
async function handOver(body: unknown): Promise<'ready' | 'failed' | 'analysing' | 'refused' | 'offline'> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    let cutOff = false
    try {
      const r = await fetch('/api/inspiration', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      // A plain no to the 1st request means nothing was taken. Later it can only mean that this page may no longer ask.
      if (r.status >= 400 && r.status < 500) return attempt === 1 ? 'refused' : 'offline'
      const result = r.ok ? ((await r.json().catch(() => null)) as { status?: string } | null) : null
      if (result?.status === 'ready' || result?.status === 'failed' || result?.status === 'analysing') return result.status
      cutOff = true
    } catch { /* no connection at this moment */ }
    // A run the platform cut off is only known to be over a few seconds later; then the next request is told so.
    if (attempt < 3) await new Promise((ok) => setTimeout(ok, cutOff ? 12000 : attempt * 2500))
  }
  return 'offline'
}

export function InspirationUpload({ projectId, lang, lastVoice, canListen, prices, t }: { projectId: string; lang: 'de' | 'en' | 'es'; lastVoice: string; canListen: boolean; prices: Prices; t: InspirationLabels }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [liked, setLiked] = useState('')
  const [voice, setVoice] = useState(lastVoice)
  const [sound, setSound] = useState(canListen)
  const [over, setOver] = useState(false)
  const [state, setState] = useState<'idle' | 'reading' | 'uploading' | 'thinking' | 'done'>('idle')
  const [at, setAt] = useState([0, 0])
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  // Once a video is uploaded it stays uploaded: if handing it over does not get through, only the hand-over is repeated.
  const [uploaded, setUploaded] = useState<Uploaded | null>(null)
  const busy = state !== 'idle' && state !== 'done'
  // A chosen video waits here first: the film maker can mark where the film really starts and ends, then starts the analysis.
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null)
  const [cut, setCut] = useState<[number, number | null]>([0, null])
  const preview = useRef<HTMLVideoElement>(null)
  const pick = (file: File | undefined) => { if (!file || busy) return; if (picked) URL.revokeObjectURL(picked.url); setError(null); setNote(null); setUploaded(null); setCut([0, null]); setMeta(null); setPicked({ file, url: URL.createObjectURL(file) }) }
  const drop = () => { if (picked) URL.revokeObjectURL(picked.url); setPicked(null); setUploaded(null); setMeta(null); setCut([0, null]); if (input.current) input.current.value = '' }
  const now = () => Math.round((preview.current?.currentTime ?? 0) * 10) / 10
  // Once the preview knows the film's size and length, the price of this analysis can be shown before it starts.
  const [meta, setMeta] = useState<{ w: number; h: number; d: number } | null>(null)
  const span = meta ? Math.max(0.5, Math.min(meta.d, cut[1] ?? meta.d) - cut[0]) : 0
  // What is known about the film belongs to the picked video: without one there is no price, and nothing to read a size from.
  const price = meta && picked ? estimateCost(sheetPlan(meta.w, meta.h, span).sheets, span, sound && canListen && picked.file.size <= VIDEO_LIMIT, prices) : null

  async function take(file: File | undefined) {
    if (!file || busy) return
    preview.current?.pause()
    setError(null); setNote(null)
    try {
      let up = uploaded
      if (!up) {
        setState('reading'); setAt([0, 0])
        const { sheets, duration, frames } = await contactSheets(file, cut[0], cut[1], (a, b) => setAt([a, b]))
        setState('uploading')
        const type = (VIDEO_TYPES as readonly string[]).includes(file.type) ? file.type : /\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4'
        const keep = file.size <= VIDEO_LIMIT
        const slot = await post<{ id: string; bucket: string; sheets: Link[]; video: Link | null }>('/api/inspiration/slot', { projectId, sheets: sheets.length, ...(keep ? { video: { type, size: file.size } } : {}) })
        const store = createClient().storage.from(slot.bucket)
        const put = async (link: Link, body: Blob, contentType: string) => { const sent = await store.uploadToSignedUrl(link.path, link.token, body, { contentType, cacheControl: '3600' }); if (sent.error) throw new Error('failed') }
        await Promise.all(sheets.map((s, i) => put(slot.sheets[i], s, 'image/jpeg')))
        // The film is stored so it can be watched next to the analysis; if that upload fails, the analysis still runs on the frames.
        const stored = slot.video ? await put(slot.video, file, type).then(() => true, () => false) : false
        up = { id: slot.id, title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 160) || 'Video', duration, frames, sheets: sheets.length, stored, from: cut[0], to: cut[1] != null && cut[1] < duration ? cut[1] : null }
        setUploaded(up)
      }
      setState('thinking')
      // A few seconds in, the page shows the new video as being taken apart; from then on it follows the run by itself.
      const peek = setTimeout(() => router.refresh(), 4000)
      const outcome = await handOver({ id: up.id, projectId, title: up.title, liked, voice, language: lang, duration: up.duration, frames: up.frames, sheets: up.sheets, video: up.stored, sound: up.stored && sound && canListen, from: up.from, ...(up.to != null ? { to: up.to } : {}) }).finally(() => clearTimeout(peek))
      if (outcome === 'refused') { setUploaded(null); throw new Error('failed') }
      // No way through right now: the video stays picked and uploaded, and the same button hands it over again.
      if (outcome === 'offline') { setError(t.errOffline); setState('idle'); return }
      if (outcome === 'ready') { setState('done'); setLiked(''); drop(); router.refresh(); setTimeout(() => setState('idle'), 2600); return }
      if (outcome === 'failed') setError(t.errKept); else setNote(t.runsOn)
      drop(); setState('idle'); router.refresh()
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      setError(code === 'unreadable_video' ? t.errRead : code === 'sheet_too_large' ? t.errBig : t.errFailed)
      setState('idle'); router.refresh()
    } finally { if (input.current) input.current.value = '' }
  }
  const label = state === 'reading' ? t.reading.replace('{i}', String(at[0])).replace('{n}', String(at[1])) : state === 'uploading' ? t.uploading : state === 'thinking' ? (sound && canListen ? t.listening : t.thinking) : state === 'done' ? t.done : t.choose

  return (
    <div className="in-up panel">
      <div className="in-fields">
        <label><span>{t.voice}</span><textarea value={voice} onChange={(e) => setVoice(e.target.value)} rows={4} maxLength={4000} placeholder={t.voiceHint} disabled={busy} /></label>
        <label><span>{t.liked}</span><textarea value={liked} onChange={(e) => setLiked(e.target.value)} rows={4} maxLength={2000} placeholder={t.likedHint} disabled={busy} /></label>
      </div>
      {canListen
        ? <label className={`in-sound${sound ? ' on' : ''}`}><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} disabled={busy} /><span><b>{t.sound}</b>{sound ? '' : ` ${t.soundOff}`}</span></label>
        : <p className="note">{t.noSound}</p>}
      {picked && (
        <div className="in-cut">
          <video ref={preview} src={picked.url} controls playsInline preload="metadata" onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth && Number.isFinite(v.duration)) setMeta({ w: v.videoWidth, h: v.videoHeight, d: v.duration }) }} />
          <div>
            <h3>{t.cutTitle}</h3>
            <p className="note">{t.cutHint}</p>
            <p className="in-range">{cut[0] === 0 && cut[1] == null ? t.whole : t.range.replace('{a}', clock(cut[0])).replace('{b}', cut[1] == null ? t.end : clock(cut[1]))}</p>
            <div className="in-cutbtns">
              <button type="button" className="btn" disabled={busy || Boolean(uploaded)} onClick={() => setCut(([, b]) => { const a = now(); return [a, b != null && b <= a ? null : b] })}>{t.setStart}</button>
              <button type="button" className="btn" disabled={busy || Boolean(uploaded)} onClick={() => setCut(([a]) => { const b = now(); return b > a + 0.5 ? [a, b] : [a, null] })}>{t.setEnd}</button>
              {(cut[0] > 0 || cut[1] != null) && !uploaded && <button type="button" className="gl-link" disabled={busy} onClick={() => setCut([0, null])}>{t.whole}</button>}
            </div>
            {price && <p className="in-cost">{t.cost.replace('{a}', money(price.low, lang)).replace('{b}', money(price.high, lang))}{price.sound > 0 ? ` ${t.costSound.replace('{c}', money(price.sound, lang))}` : ''}</p>}
            <div className="in-cutbtns">
              <button type="button" className={`btn primary sb${busy ? ' is-pending' : ''}${state === 'done' ? ' is-done' : ''}`} disabled={busy} aria-busy={busy} onClick={() => void take(picked.file)}>
                <span className="sb-label">{busy || state === 'done' ? label : uploaded ? t.again : t.go}</span>
                <span className="sb-mark" aria-hidden="true">{busy ? <i className="sb-spin"></i> : state === 'done' ? '✓' : null}</span>
              </button>
              {!busy && <button type="button" className="gl-link" onClick={drop}>{t.other}</button>}
            </div>
          </div>
        </div>
      )}
      <div hidden={Boolean(picked)} className={`gl-up gl-drop${over ? ' over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); if (!busy) setOver(true) }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
        onDrop={(e) => { e.preventDefault(); setOver(false); pick(Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name))) }}>
        <p className="gl-drophint">{over ? t.dropNow : t.drop}</p>
        <input ref={input} type="file" hidden accept="video/*" onChange={(e) => pick(e.target.files?.[0])} />
        <button type="button" className={`btn primary sb${busy ? ' is-pending' : ''}${state === 'done' ? ' is-done' : ''}`} disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
          <span className="sb-label">{label}</span>
          <span className="sb-mark" aria-hidden="true">{busy ? <i className="sb-spin"></i> : state === 'done' ? '✓' : null}</span>
        </button>
        <p className="note">{t.note}</p>
      </div>
      {error && <p role="alert" className="in-msg bad">{error}</p>}
      {note && <p role="status" className="in-msg">{note}</p>}
    </div>
  )
}
