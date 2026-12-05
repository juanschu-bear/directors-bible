'use client'

import { useRef, useState } from 'react'
import { SubmitButton } from './SubmitButton'

export type KnowledgeAddLabels = Record<'title' | 'titleHint' | 'category' | 'categoryHint' | 'body' | 'bodyHint' | 'source' | 'file' | 'fileHint' | 'fileBad' | 'save', string>

/** Throws something into the knowledge base: typed, pasted, or read from a text file. The form empties itself once the entry is saved. */
export function KnowledgeAdd({ action, categories, t }: { action: (form: FormData) => Promise<void>; categories: string[]; t: KnowledgeAddLabels }) {
  const form = useRef<HTMLFormElement>(null)
  const [bad, setBad] = useState(false)
  async function read(file: File | undefined) {
    if (!file || !form.current) return
    // Plain text is read here in the browser. Other formats are pasted in for now.
    if (file.size > 400_000 || !/\.(txt|md|markdown|csv|srt|vtt)$/i.test(file.name)) { setBad(true); return }
    setBad(false)
    const body = form.current.elements.namedItem('body') as HTMLTextAreaElement, title = form.current.elements.namedItem('title') as HTMLInputElement
    body.value = (await file.text()).slice(0, 40000)
    if (!title.value) title.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 160)
  }
  return (
    <form ref={form} className="kb-add panel tint c-teal" action={async (data) => { await action(data); form.current?.reset() }}>
      <div className="kb-row">
        <label><span>{t.title}</span><input name="title" required maxLength={160} placeholder={t.titleHint} /></label>
        <label><span>{t.category}</span><input name="category" maxLength={60} list="kb-categories" placeholder={t.categoryHint} /></label>
      </div>
      <datalist id="kb-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <label><span>{t.body}</span><textarea name="body" required rows={7} maxLength={40000} placeholder={t.bodyHint} /></label>
      <div className="kb-row">
        <label><span>{t.source}</span><input name="source" type="url" maxLength={600} placeholder="https://" /></label>
        <label><span>{t.file}</span><input type="file" accept=".txt,.md,.markdown,.csv,.srt,.vtt,text/plain" onChange={(e) => void read(e.target.files?.[0])} /><small className="note">{bad ? t.fileBad : t.fileHint}</small></label>
      </div>
      <SubmitButton className="btn primary">{t.save}</SubmitButton>
    </form>
  )
}
