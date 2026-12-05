'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ideaFields, type Idea } from '@/lib/inspiration-shared'

type Prompt = { id: string; name: string; version: number; placeholders: string[] }
type Labels = { template: string; run: string; running: string; errMissing: string; errUpstream: string; errFailed: string }

export function StageRunner({ stage, prompts, labels, initial, initialNote }: { stage: number; prompts: Prompt[]; labels: Labels; initial?: Idea; initialNote?: string }) {
  const router = useRouter()
  const [promptId, setPromptId] = useState(prompts[0]?.id ?? '')
  // An idea taken over from an inspiration fills every field of the step, ready to run or to edit.
  const [values, setValues] = useState<Record<string, string>>(() => (initial && prompts[0] ? ideaFields(initial, prompts[0].placeholders) : {}))
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const prompt = prompts.find((p) => p.id === promptId)

  async function run() {
    if (!prompt) return
    setBusy(true); setError(null); setText('')
    try {
      const response = await fetch('/api/stages/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage, promptVersionId: prompt.id, values: Object.fromEntries(prompt.placeholders.map((k) => [k, values[k] ?? ''])) }),
      })
      if (!response.ok || !response.body) throw new Error('stage_failed')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parts = buffer.split('\n\n')
        buffer = parts.pop() ?? ''
        for (const part of parts) {
          if (!part.startsWith('data: ')) continue
          const event = JSON.parse(part.slice(6))
          if (event.type === 'text') setText((t) => t + event.text)
          if (event.type === 'error') {
            setError(event.code === 'missing_placeholder' ? labels.errMissing.replace('{x}', event.placeholder ?? '') : event.code === 'approve_upstream_stages_first' ? labels.errUpstream : labels.errFailed)
          }
        }
      }
      router.refresh()
    } catch {
      setError(labels.errFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {prompts.length > 1 && (
        <div className="field"><label htmlFor={`tpl-${stage}`}>{labels.template}</label>
          <select className="input" id={`tpl-${stage}`} value={promptId} onChange={(e) => setPromptId(e.target.value)}>
            {prompts.map((p) => <option key={p.id} value={p.id}>{p.name} (v{p.version})</option>)}
          </select>
        </div>
      )}
      {initial && initialNote && <p className="note">{initialNote}</p>}
      {prompt?.placeholders.map((k) => (
        <div className="field" key={k}><label htmlFor={`ph-${stage}-${k}`}>{k}</label>
          <textarea className="input" id={`ph-${stage}-${k}`} value={values[k] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}></textarea>
        </div>
      ))}
      <button type="button" className="btn primary" disabled={busy || !prompt} onClick={run} style={{ justifySelf: 'start' }}>{busy ? labels.running : labels.run}</button>
      {error && <p role="alert" style={{ color: 'var(--coral)', fontWeight: 600 }}>{error}</p>}
      {text && <div className="promptbox" style={{ whiteSpace: 'pre-wrap', maxHeight: 420, overflow: 'auto' }}>{text}</div>}
    </div>
  )
}
