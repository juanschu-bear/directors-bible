'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { SHEET_BYTES, SHEET_LIMIT } from '@/lib/inspiration-shared'

export type InspirationLabels = {
  drop: string; dropNow: string; choose: string; liked: string; likedHint: string; voice: string; voiceHint: string
  note: string; reading: string; thinking: string; done: string; errRead: string; errFailed: string; errBig: string
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Pulls still frames out of the video inside the browser and lays them on contact sheets, each frame with its time. The video itself never leaves the device. */
async function contactSheets(file: File, onStep: (done: number, of: number) => void) {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url
  try {
    await new Promise<void>((ok, no) => { video.onloadedmetadata = () => ok(); video.onerror = () => no(new Error('unreadable_video')) })
    const { duration, videoWidth: w, videoHeight: h } = video
    if (!duration || !w || !h || !Number.isFinite(duration)) throw new Error('unreadable_video')
    const upright = h > w
    const [cols, rows, tileW] = upright ? [6, 3, 256] : [4, 5, 384]
    const tileH = Math.round(tileW * h / w / 2) * 2
    const perSheet = cols * rows
    const count = Math.min(perSheet * SHEET_LIMIT, Math.max(perSheet, Math.round(duration * 1.5)))
    const times = Array.from({ length: count }, (_, i) => Math.min(duration - 0.05, (i + 0.5) * duration / count))
    const sheets: string[] = []
    let canvas: HTMLCanvasElement | null = null, ctx: CanvasRenderingContext2D | null = null
    const flush = async () => {
      if (!canvas) return
      for (const q of [0.74, 0.6, 0.45]) {
        const blob = await new Promise<Blob | null>((ok) => canvas!.toBlob(ok, 'image/jpeg', q))
        if (blob && blob.size <= SHEET_BYTES) {
          const bytes = new Uint8Array(await blob.arrayBuffer()); let bin = ''
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
          sheets.push(btoa(bin)); canvas = null; return
        }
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
      ctx!.font = '600 15px system-ui, sans-serif'; ctx!.fillStyle = 'rgba(0,0,0,.7)'; ctx!.fillRect(x, y, 46, 22); ctx!.fillStyle = '#fff'; ctx!.fillText(clock(t), x + 6, y + 16)
      onStep(i + 1, count)
    }
    await flush()
    return { sheets, duration: Math.round(duration * 100) / 100, frames: count }
  } finally { URL.revokeObjectURL(url) }
}

export function InspirationUpload({ projectId, lang, lastVoice, t }: { projectId: string; lang: 'de' | 'en' | 'es'; lastVoice: string; t: InspirationLabels }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [liked, setLiked] = useState('')
  const [voice, setVoice] = useState(lastVoice)
  const [over, setOver] = useState(false)
  const [state, setState] = useState<'idle' | 'reading' | 'thinking' | 'done'>('idle')
  const [at, setAt] = useState([0, 0])
  const [error, setError] = useState<string | null>(null)
  const busy = state === 'reading' || state === 'thinking'

  async function take(file: File | undefined) {
    if (!file || busy) return
    setError(null); setState('reading'); setAt([0, 0])
    try {
      const { sheets, duration, frames } = await contactSheets(file, (a, b) => setAt([a, b]))
      setState('thinking')
      const title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 160) || 'Video'
      const r = await fetch('/api/inspiration', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, title, liked, voice, language: lang, duration, frames, sheets }) })
      const json = await r.json().catch(() => ({}))
      if (!r.ok || json.status !== 'ready') throw new Error(r.status === 413 ? 'too_big' : 'failed')
      setState('done'); setLiked(''); router.refresh(); setTimeout(() => setState('idle'), 2600)
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      setError(code === 'unreadable_video' ? t.errRead : code === 'too_big' || code === 'sheet_too_large' ? t.errBig : t.errFailed)
      setState('idle'); router.refresh()
    } finally { if (input.current) input.current.value = '' }
  }

  return (
    <div className="in-up panel">
      <div className="in-fields">
        <label><span>{t.voice}</span><textarea value={voice} onChange={(e) => setVoice(e.target.value)} rows={4} maxLength={4000} placeholder={t.voiceHint} disabled={busy} /></label>
        <label><span>{t.liked}</span><textarea value={liked} onChange={(e) => setLiked(e.target.value)} rows={4} maxLength={2000} placeholder={t.likedHint} disabled={busy} /></label>
      </div>
      <div className={`gl-up gl-drop${over ? ' over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); if (!busy) setOver(true) }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name))) }}>
        <p className="gl-drophint">{over ? t.dropNow : t.drop}</p>
        <input ref={input} type="file" hidden accept="video/*" onChange={(e) => void take(e.target.files?.[0])} />
        <button type="button" className={`btn primary sb${busy ? ' is-pending' : ''}${state === 'done' ? ' is-done' : ''}`} disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
          <span className="sb-label">{state === 'reading' ? t.reading.replace('{i}', String(at[0])).replace('{n}', String(at[1])) : state === 'thinking' ? t.thinking : state === 'done' ? t.done : t.choose}</span>
          <span className="sb-mark" aria-hidden="true">{busy ? <i className="sb-spin"></i> : state === 'done' ? '✓' : null}</span>
        </button>
        <p className="note">{t.note}</p>
      </div>
      {error && <p role="alert" className="note" style={{ color: 'var(--coral)' }}>{error}</p>}
    </div>
  )
}
