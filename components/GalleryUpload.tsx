'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { uploadClip, uploadMusic, uploadVariant } from '@/lib/gallery-client'

type Labels = { choose: string; busy: string; done: string; error: string; tooBig: string; progress?: string; drop?: string; dropNow?: string; folder?: string; folderHint?: string }
const VIDEO = /\.(mp4|mov)$/i

/** Everything that was dropped: single files, and the files inside dropped folders, however deep. */
type Dropped = { file: File; folder: string }
async function droppedFiles(data: DataTransfer): Promise<Dropped[]> {
  const entries = Array.from(data.items).map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => Boolean(e))
  if (entries.length === 0) return Array.from(data.files).map((file) => ({ file, folder: '' }))
  const out: Dropped[] = []
  // A dropped folder gives its name to everything inside it, however deep.
  const walk = async (entry: FileSystemEntry, folder: string): Promise<void> => {
    if (entry.isFile) { out.push({ file: await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no)), folder }); return }
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    // A folder hands out its content in portions; an empty portion means it is through.
    for (;;) {
      const part = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
      if (part.length === 0) break
      for (const e of part) await walk(e, folder || entry.name)
    }
  }
  for (const e of entries) await walk(e, '')
  return out.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }))
}
const SEND = { music: uploadMusic, video: uploadVariant, clip: uploadClip }
// Every kind of material has its colour: picture, music, and the finished film.
const TONE = { clip: 'k-pic', music: 'k-music', video: 'k-made' }

/** 1 button that takes files, shows that it is working, and says when every file has arrived. */
export function GalleryUpload({ kind, projectId, labels, primary = false, folders = [] }: { kind: 'music' | 'video' | 'clip'; projectId: string; labels: Labels; primary?: boolean; folders?: string[] }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [at, setAt] = useState([0, 0])
  const [over, setOver] = useState(false)
  const [folder, setFolder] = useState('')
  const send = async (items: Dropped[]) => {
    const files = items.map((i) => i.file)
    if (files.length === 0) return
    setError(null)
    setState('busy')
    try {
      for (const [i, item] of items.entries()) { setAt([i + 1, files.length]); await (kind === 'clip' ? uploadClip(item.file, projectId, item.folder || folder) : SEND[kind](item.file, projectId)) }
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
  const zone = Boolean(labels.drop)
  const drop = zone ? {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); if (state !== 'busy') setOver(true) },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); setOver(false)
      if (state === 'busy') return
      void droppedFiles(e.dataTransfer).then((items) => send(kind === 'music' ? items : items.filter((i) => VIDEO.test(i.file.name))))
    },
  } : {}
  return (
    <div className={`gl-up tint ${TONE[kind]}${zone ? ' gl-drop' : ''}${over ? ' over' : ''}`} {...drop}>
      {zone && <p className="gl-drophint">{over ? labels.dropNow : labels.drop}</p>}
      <input ref={input} type="file" hidden multiple accept={kind === 'music' ? 'audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a' : 'video/mp4,video/quicktime'} onChange={(e) => void send(Array.from(e.target.files ?? []).map((file) => ({ file, folder: '' })))} />
      <button type="button" className={`btn ${primary ? 'primary' : 'ghost'} sb${state === 'busy' ? ' is-pending' : ''}${state === 'done' ? ' is-done' : ''}`} disabled={state === 'busy'} aria-busy={state === 'busy'} onClick={() => input.current?.click()}>
        <span className="sb-label">{state === 'busy' ? (at[1] > 1 && labels.progress ? labels.progress.replace('{i}', String(at[0])).replace('{n}', String(at[1])) : labels.busy) : state === 'done' ? labels.done : labels.choose}</span>
        <span className="sb-mark" aria-hidden="true">{state === 'busy' ? <i className="sb-spin"></i> : state === 'done' ? '✓' : null}</span>
      </button>
      {labels.folder && (
        <label className="gl-folder">
          <span>{labels.folder}</span>
          <input value={folder} onChange={(e) => setFolder(e.target.value)} maxLength={80} placeholder={labels.folderHint} list={`folders-${projectId}`} disabled={state === 'busy'} />
          <datalist id={`folders-${projectId}`}>{folders.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
      )}
      {error && <p role="alert" className="note" style={{ color: 'var(--coral)' }}>{error}</p>}
    </div>
  )
}
