'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { uploadClip, uploadMusic, uploadVariant } from '@/lib/gallery-client'

type Labels = { choose: string; busy: string; done: string; error: string; tooBig: string; progress?: string }
const SEND = { music: uploadMusic, video: uploadVariant, clip: uploadClip }

/** 1 button that takes files, shows that it is working, and says when every file has arrived. */
export function GalleryUpload({ kind, projectId, labels, primary = false }: { kind: 'music' | 'video' | 'clip'; projectId: string; labels: Labels; primary?: boolean }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [at, setAt] = useState([0, 0])
  const send = async (files: File[]) => {
    if (files.length === 0) return
    setError(null)
    setState('busy')
    try {
      for (const [i, file] of files.entries()) { setAt([i + 1, files.length]); await SEND[kind](file, projectId) }
      setState('done')
      router.refresh()
      setTimeout(() => setState('idle'), 2600)
    } catch (e) {
      const code = e instanceof Error ? e.message : String(e)
      setError(code === 'file_too_large' ? labels.tooBig : labels.error.replace('{x}', code))
      setState('idle')
    } finally {
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div className="gl-up">
      <input ref={input} type="file" hidden multiple accept={kind === 'music' ? 'audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a' : 'video/mp4,video/quicktime'} onChange={(e) => void send(Array.from(e.target.files ?? []))} />
      <button type="button" className={`btn ${primary ? 'primary' : 'ghost'} sb${state === 'busy' ? ' is-pending' : ''}${state === 'done' ? ' is-done' : ''}`} disabled={state === 'busy'} aria-busy={state === 'busy'} onClick={() => input.current?.click()}>
        <span className="sb-label">{state === 'busy' ? (at[1] > 1 && labels.progress ? labels.progress.replace('{i}', String(at[0])).replace('{n}', String(at[1])) : labels.busy) : state === 'done' ? labels.done : labels.choose}</span>
        <span className="sb-mark" aria-hidden="true">{state === 'busy' ? <i className="sb-spin"></i> : state === 'done' ? '✓' : null}</span>
      </button>
      {error && <p role="alert" className="note" style={{ color: 'var(--coral)' }}>{error}</p>}
    </div>
  )
}
