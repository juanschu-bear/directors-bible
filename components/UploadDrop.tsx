'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { uploadImage } from '@/lib/upload-client'

const MAX_BYTES = 4 * 1024 * 1024

type Labels = { title: string; sub: string; choose: string; uploading: string; error: string; tooBig: string }

export function UploadDrop({ target, labels, compact = false }: { target: { shotId?: string; assetViewId?: string }; labels: Labels; compact?: boolean }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = useCallback(async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (images.length === 0) return
    setError(null)
    setBusy(true)
    try {
      for (const file of images) {
        if (file.size > MAX_BYTES) throw new Error(labels.tooBig)
        await uploadImage(file, target)
      }
      router.refresh()
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg === labels.tooBig ? msg : labels.error.replace('{x}', msg))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }, [labels, router, target])

  useEffect(() => {
    if (compact) return
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? [])
      if (files.length > 0) void send(files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [send, compact])

  if (compact) {
    return (
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void send(Array.from(e.dataTransfer.files)) }}
      >
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void send(Array.from(e.target.files ?? []))} />
        <button type="button" className="btn ghost" disabled={busy} style={{ width: '100%', fontSize: '.85rem', padding: '8px 10px', ...(over ? { borderColor: 'var(--brass)' } : {}) }} onClick={() => input.current?.click()}>{busy ? labels.uploading : labels.title}</button>
        {error && <p role="alert" className="note" style={{ color: 'var(--coral)', marginTop: 6 }}>{error}</p>}
      </div>
    )
  }

  return (
    <div>
      <div
        className="drop"
        style={over ? { borderColor: 'var(--brass)', background: 'var(--brassbg)' } : undefined}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void send(Array.from(e.dataTransfer.files)) }}
      >
        <b>{busy ? labels.uploading : labels.title}</b>
        <span>{labels.sub}</span>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => void send(Array.from(e.target.files ?? []))} />
        <button type="button" className="btn primary" disabled={busy} style={{ marginTop: 10 }} onClick={() => input.current?.click()}>{labels.choose}</button>
      </div>
      {error && <p role="alert" className="note" style={{ color: 'var(--coral)', marginTop: 8 }}>{error}</p>}
    </div>
  )
}
