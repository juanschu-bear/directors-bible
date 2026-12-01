'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { clock, SHEET_BYTES, SHEET_LIMIT, VIDEO_LIMIT, VIDEO_TYPES } from '@/lib/inspiration-shared'

export type InspirationLabels = {
  drop: string; dropNow: string; choose: string; liked: string; likedHint: string; voice: string; voiceHint: string
  note: string; reading: string; uploading: string; listening: string; thinking: string; done: string; errRead: string; errFailed: string; errBig: string
  sound: string; soundOff: string; noSound: string
}
type Link = { path: string; token: string }

/** Pulls still frames out of the video inside the browser and lays them on contact sheets, each frame with its time, about 1 frame per second. */
async function contactSheets(file: File, onStep: (done: number, of: number) => void) {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url
  try {
    await new Promise<void>((ok, no) => { video.onloadedmetadata = () => ok(); video.onerror = () => no(new Error('unreadable_video')) })
    const { duration, videoWidth: w, videoHeight: h } = video
    if (!duration || !w || !h || !Number.isFinite(duration)) throw new Error('unreadable_video')
    const [cols, rows, tileW] = h > w ? [5, 3, 304] : [3, 4, 512]
    const tileH = Math.round(tileW * h / w / 2) * 2
    const perSheet = cols * rows
    const count = Math.min(perSheet * SHEET_LIMIT, Math.max(perSheet, Math.round(duration)))
    const times = Array.from({ length: count }, (_, i) => Math.min(duration - 0.05, (i + 0.5) * duration / count))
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

export function InspirationUpload({ projectId, lang, lastVoice, canListen, t }: { projectId: string; lang: 'de' | 'en' | 'es'; lastVoice: string; canListen: boolean; t: InspirationLabels }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [liked, setLiked] = useState('')
  const [voice, setVoice] = useState(lastVoice)
  const [sound, setSound] = useState(canListen)
  const [over, setOver] = useState(false)
  const [state, setState] = useState<'idle' | 'reading' | 'uploading' | 'thinking' | 'done'>('idle')
  const [at, setAt] = useState([0, 0])
  const [error, setError] = useState<string | null>(null)
  const busy = state !== 'idle' && state !== 'done'

  async function take(file: File | undefined) {
    if (!file || busy) return
    setError(null); setState('reading'); setAt([0, 0])
    try {
      const { sheets, duration, frames } = await contactSheets(file, (a, b) => setAt([a, b]))
      setState('uploading')
      const type = (VIDEO_TYPES as readonly string[]).includes(file.type) ? file.type : /\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4'
      const keep = file.size <= VIDEO_LIMIT
      const slot = await post<{ id: string; bucket: string; sheets: Link[]; video: Link | null }>('/api/inspiration/slot', { projectId, sheets: sheets.length, ...(keep ? { video: { type, size: file.size } } : {}) })
      const store = createClient().storage.from(slot.bucket)
      const put = async (link: Link, body: Blob, contentType: string) => { const sent = await store.uploadToSignedUrl(link.path, link.token, body, { contentType, cacheControl: '3600' }); if (sent.error) throw new Error('failed') }
      await Promise.all(sheets.map((s, i) => put(slot.sheets[i], s, 'image/jpeg')))
      // The film is stored so it can be watched next to the analysis; if that upload fails, the analysis still runs on the frames.
      const stored = slot.video ? await put(slot.video, file, type).then(() => true, () => false) : false
      setState('thinking')
      const title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 160) || 'Video'
      const result = await post<{ status: string }>('/api/inspiration', { id: slot.id, projectId, title, liked, voice, language: lang, duration, frames, sheets: sheets.length, video: stored, sound: stored && sound && canListen })
      if (result.status !== 'ready') throw new Error('failed')
      setState('done'); setLiked(''); router.refresh(); setTimeout(() => setState('idle'), 2600)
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
      <div className={`gl-up gl-drop${over ? ' over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); if (!busy) setOver(true) }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name))) }}>
        <p className="gl-drophint">{over ? t.dropNow : t.drop}</p>
        <input ref={input} type="file" hidden accept="video/*" onChange={(e) => void take(e.target.files?.[0])} />
        <button type="button" className={`btn primary sb${busy ? ' is-pending' : ''}${state === 'done' ? ' is-done' : ''}`} disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
          <span className="sb-label">{label}</span>
          <span className="sb-mark" aria-hidden="true">{busy ? <i className="sb-spin"></i> : state === 'done' ? '✓' : null}</span>
        </button>
        <p className="note">{t.note}</p>
      </div>
      {error && <p role="alert" className="note" style={{ color: 'var(--coral)' }}>{error}</p>}
    </div>
  )
}
