'use client'

import { useRef, useState, useTransition } from 'react'
import { speak } from '@/app/[lang]/material/actions'

type Voice = { id: string; name: string; previewUrl: string | null }
type Model = { id: string; name: string; limit: number | null }
export type StudioLabels = {
  voice: string; model: string; text: string; textHint: string; tags: string; tagNames: Record<string, string>; folder: string; folderHint: string
  cost: string; tooLong: string; go: string; busy: string; done: string; preview: string
  errors: Record<string, string>
}
// Only tags the provider itself shows as examples; anything else can be typed by hand.
const TAGS = ['whispering', 'excited', 'laughing'] as const
const PREFERRED = 'eleven_v4'

/** Voice studio: pick a voice and a model, write the text, hear it spoken. The take lands in the project's material. */
export function VoiceStudio({ projectId, voices, models, folders, t }: { projectId: string; voices: Voice[]; models: Model[]; folders: string[]; t: StudioLabels }) {
  const area = useRef<HTMLTextAreaElement>(null)
  const [voiceId, setVoiceId] = useState(voices[0]?.id ?? '')
  const [model, setModel] = useState(models.find((m) => m.id === PREFERRED)?.id ?? models[0]?.id ?? PREFERRED)
  const [text, setText] = useState('')
  const [folder, setFolder] = useState('')
  const [state, setState] = useState<'idle' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const voice = voices.find((v) => v.id === voiceId)
  const limit = Math.min(5000, models.find((m) => m.id === model)?.limit ?? 5000)
  const count = text.trim().length
  const over = count > limit

  function tag(name: string) {
    const el = area.current
    const at = el ? el.selectionStart : text.length
    const next = `${text.slice(0, at)}[${name}] ${text.slice(at)}`
    setText(next)
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + name.length + 3, at + name.length + 3) })
  }
  function go() {
    if (!voice || count === 0 || over) return
    setError(null)
    start(async () => {
      const r = await speak({ projectId, voiceId: voice.id, voiceName: voice.name, model, text: text.trim(), folder: folder.trim() })
      if (r.ok) { setState('done'); setTimeout(() => setState('idle'), 2600) } else setError(t.errors[r.code] ?? t.errors.failed)
    })
  }

  return (
    <div className="vs panel tint k-voice">
      <div className="vs-pick">
        <label><span>{t.voice}</span>
          <select value={voiceId} onChange={(e) => setVoiceId(e.target.value)} disabled={pending}>{voices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
        </label>
        <label><span>{t.model}</span>
          <select value={model} onChange={(e) => setModel(e.target.value)} disabled={pending}>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        </label>
        <label><span>{t.folder}</span>
          <input value={folder} onChange={(e) => setFolder(e.target.value)} maxLength={80} placeholder={t.folderHint} list={`vs-folders-${projectId}`} disabled={pending} />
          <datalist id={`vs-folders-${projectId}`}>{folders.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
      </div>
      {voice?.previewUrl && <div className="vs-preview"><span>{t.preview.replace('{x}', voice.name)}</span><audio key={voice.id} src={voice.previewUrl} controls preload="none" /></div>}
      <label className="vs-text"><span>{t.text}</span>
        <textarea ref={area} value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={t.textHint} disabled={pending} aria-invalid={over} />
      </label>
      <div className="vs-tags" role="group" aria-label={t.tags}>
        <span>{t.tags}</span>
        {TAGS.map((name) => <button type="button" key={name} onClick={() => tag(name)} disabled={pending}>{t.tagNames[name]}</button>)}
      </div>
      <div className="vs-go">
        <p className={over ? 'vs-over' : ''} role={over ? 'alert' : undefined}>{over ? t.tooLong.replace('{n}', String(limit)) : t.cost.replace('{n}', String(count))}</p>
        <button type="button" className={`btn primary sb${pending ? ' is-pending' : ''}${state === 'done' ? ' is-done' : ''}`} onClick={go} disabled={pending || count === 0 || over || !voice} aria-busy={pending}>
          <span className="sb-label">{pending ? t.busy : state === 'done' ? t.done : t.go}</span>
          <span className="sb-mark" aria-hidden="true">{pending ? <i className="sb-spin"></i> : state === 'done' ? '✓' : null}</span>
        </button>
      </div>
      {error && <p role="alert" className="note" style={{ color: 'var(--coral)' }}>{error}</p>}
    </div>
  )
}
