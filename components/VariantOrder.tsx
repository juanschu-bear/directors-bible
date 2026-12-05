'use client'

import { useState } from 'react'
import { CopyButton } from '@/components/CopyButton'
import { orderCount, orderText } from '@/lib/variants-validation'

type T = Record<string, string>
const LENGTHS = [15, 25, 40, 60, 90]

function toggle<V>(list: V[], value: V) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

/** Everything that is switched on is combined with everything else; the result is 1 order to copy into the chat. */
export function VariantOrder({ project, projectId, knownHooks, music, t }: { project: string; projectId: string; knownHooks: string[]; music: { id: string; name: string }[]; t: T }) {
  const [hooks, setHooks] = useState(knownHooks)
  const [onHooks, setOnHooks] = useState<string[]>(knownHooks.slice(0, 3))
  const [draft, setDraft] = useState('')
  const [lengths, setLengths] = useState([40, 25])
  const [formats, setFormats] = useState(['16:9', '9:16'])
  const [subs, setSubs] = useState(['none'])
  const [tracks, setTracks] = useState(['none'])
  const add = () => {
    const h = draft.trim().slice(0, 80)
    if (!h) return
    if (!hooks.includes(h)) setHooks([...hooks, h])
    if (!onHooks.includes(h)) setOnHooks([...onHooks, h])
    setDraft('')
  }
  const n = onHooks.length === 0 ? 0 : orderCount([onHooks.length, lengths.length, formats.length, subs.length, tracks.length])
  const subName = { none: t.oNone, words: t.subWords, sentences: t.subSentences } as Record<string, string>
  const trackName = (id: string) => (id === 'none' ? t.oNone : music.find((m) => m.id === id)?.name ?? id)
  const chip = (key: string, on: boolean, press: () => void, text: string) => (
    <button key={key} type="button" className="vc-chip" aria-pressed={on} onClick={press}>{text}</button>
  )
  const text = orderText({
    project, projectId, hooks: onHooks, lengths, formats,
    subtitles: subs.map((s) => ({ none: 'none', words: 'word by word', sentences: 'whole sentences' })[s] ?? s),
    music: tracks.map((id) => (id === 'none' ? 'none' : `${trackName(id)} (${id})`)),
  })
  return (
    <div className="panel gl-order">
      <div className="vc-filters">
        <div className="vc-row tint c-coral">
          <span className="vc-cap">{t.oHook}</span>
          {hooks.map((h) => chip(h, onHooks.includes(h), () => setOnHooks(toggle(onHooks, h)), h))}
          <span className="gl-add">
            <label className="sr-only" htmlFor="gl-hook">{t.oHookAdd}</label>
            <input id="gl-hook" value={draft} maxLength={80} placeholder={t.oHookAdd} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
            <button type="button" className="btn ghost" onClick={add} disabled={!draft.trim()}>{t.oAdd}</button>
          </span>
        </div>
        <div className="vc-row tint k-pic"><span className="vc-cap">{t.oLength}</span>{LENGTHS.map((l) => chip(String(l), lengths.includes(l), () => setLengths(toggle(lengths, l)), `${l} s`))}</div>
        <div className="vc-row tint k-pic"><span className="vc-cap">{t.oFormat}</span>{([['16:9', t.fWide], ['9:16', t.fTall], ['1:1', t.fSquare]] as const).map(([f, name]) => chip(f, formats.includes(f), () => setFormats(toggle(formats, f)), name))}</div>
        <div className="vc-row tint k-voice"><span className="vc-cap">{t.oSubs}</span>{['none', 'words', 'sentences'].map((s) => chip(s, subs.includes(s), () => setSubs(toggle(subs, s)), subName[s]))}</div>
        <div className="vc-row tint k-music">
          <span className="vc-cap">{t.oMusic}</span>
          {chip('none', tracks.includes('none'), () => setTracks(toggle(tracks, 'none')), t.oNone)}
          {music.map((m) => chip(m.id, tracks.includes(m.id), () => setTracks(toggle(tracks, m.id)), m.name))}
          {music.length === 0 && <span className="note">{t.oNoMusic}</span>}
        </div>
      </div>
      <div className="gl-sum tint k-made">
        <strong>{t.oSum.replace('{n}', String(n))}</strong>
        <p role="status">{n === 0 ? t.oNeed : t.oSumNote}</p>
        {n > 0 && <CopyButton text={text} label={t.oCopy} done={t.oCopied} />}
      </div>
    </div>
  )
}
