'use client'

import { useEffect, useRef, useState, type PointerEvent as Pointer, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { cutSpotsAction, undoSpotAction } from '@/app/[lang]/gallery/plan/actions'
import type { Bildplan, PlanEdit } from '@/lib/orders/bildplan'
import { MAX_SPOTS, type ReadSpot, type Spot, type SpotBox, type SpotChange } from '@/lib/orders/spots-shared'

type T = Record<string, string>
/** 1 note as the page holds it: the place, what is said about it, and a small picture of the moment with the mark (null when the browser can't take one). */
export type SpotNote = Spot & { id: string; picture: string | null }
type Draft = { at: number; box: SpotBox | null; text: string; picture: string | null }
type Read = { stamp: string; notes: ReadSpot[]; off: string[] }

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const fill = (s: string, map: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(map[k] ?? ''))
const short = (s: string, n = 64) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const video = () => document.getElementById('bp-video') as HTMLVideoElement | null
const clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(b, n))

const ICON = {
  mark: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15M12 9v6M9 12h6" /></svg>,
  mic: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="3" width="7" height="12" rx="3.5" /><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V21" /></svg>,
  stop: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" /></svg>,
  x: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  tick: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  ask: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v6M12 16.6v.4" /></svg>,
}

/**
 * Takes a small picture of 1 moment with the mark drawn in. It uses a video of its own, off the page, so the one the user watches is never
 * touched; where the browser doesn't allow it, there is no picture and the note goes without one.
 */
async function takePicture(src: string, at: number, box: SpotBox | null): Promise<string | null> {
  const v = document.createElement('video')
  try {
    v.crossOrigin = 'anonymous'; v.muted = true; v.playsInline = true; v.preload = 'auto'
    const wait = (name: string) => new Promise<void>((ok, no) => { v.addEventListener(name, () => ok(), { once: true }); v.addEventListener('error', () => no(new Error('video')), { once: true }); setTimeout(() => no(new Error('late')), 9000) })
    const loaded = wait('loadeddata')
    v.src = src; v.load(); await loaded
    const there = wait('seeked')
    v.currentTime = Math.min(at, Math.max(0, (v.duration || at) - 0.05)); await there
    const k = 420 / Math.max(v.videoWidth, v.videoHeight), c = document.createElement('canvas')
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k)
    const g = c.getContext('2d')
    if (!g || !c.width) return null
    g.drawImage(v, 0, 0, c.width, c.height)
    if (box) { g.lineWidth = 4; g.strokeStyle = '#ff5a3c'; g.strokeRect(box.x * c.width, box.y * c.height, box.w * c.width, box.h * c.height) }
    for (const q of [0.72, 0.5, 0.32]) { const d = c.toDataURL('image/jpeg', q).split(',')[1] ?? ''; if (d && d.length <= 88_000) return d }
    return null
  } catch { return null } finally { v.removeAttribute('src'); v.load() }
}

/** What 1 change does, in plain words. The words come from the change itself, so what the user reads is exactly what is cut. */
export function sayChange(c: SpotChange, plan: Bildplan, t: T): string {
  const keep = (i: number) => { const k = plan.keeps.find((x) => x.i === i); return short(k?.text ?? '', 42) }
  const pic = (i: number) => { const r = plan.rows.find((x) => x.pic === i); return short(r?.graphic && r.form === 'graphic' ? r.graphic.text : r?.idea || r?.name || t.spPicture) }
  switch (c.do) {
    case 'pic_out': return fill(t.spDo_pic_out, { x: pic(c.pic) })
    case 'pic_swap': { const a = plan.rows.find((x) => x.pic === c.pic)?.alts.find((x) => x.n === c.n); return a?.name ? fill(t.spDo_pic_swap, { x: pic(c.pic), y: short(a.name) }) : fill(t.spDo_pic_swapOther, { x: pic(c.pic) }) }
    case 'pic_form': return fill(t[`spDo_form_${c.form}`], { x: pic(c.pic) })
    case 'person': { const n = plan.people.length; return fill(t.spDo_person, { p: n === 2 ? [t.personLeft, t.personRight][c.person] : n === 3 ? [t.personLeft, t.personMid, t.personRight][c.person] : fill(t.pN, { n: c.person + 1 }), x: keep(c.keep) }) }
    case 'room': return fill(t.spDo_room, { x: keep(c.keep) })
    case 'zoom': return fill(t[`spDo_zoom_${c.size}`], { x: keep(c.keep) })
    case 'cut': return fill(t.spDo_cut, { x: keep(c.keep) })
    case 'back': return fill(t.spDo_back, { x: keep(c.keep) })
    case 'music': return fill(t[`spDo_music_${c.level}`], { x: keep(c.keep) })
    case 'spell': return fill(c.all ? t.spDo_spellAll : t.spDo_spell, { w: c.w, to: c.to })
    case 'unspell': return fill(t.spDo_spell, { w: c.to, to: c.w })
    case 'title': return c.text ? fill(t.spDo_title, { x: c.text }) : t.spDo_titleOut
    case 'block_out': return fill(t.spDo_block, { x: keep(c.keep) })
  }
}

const storeKey = (id: string) => `dos:spots:${id}`

/** Everything the notes need, shared by the video (where a place is marked) and the panel (where it is said what should change). */
export function useSpots(plan: Bildplan, t: T, lang: string) {
  const router = useRouter()
  const [notes, setNotes] = useState<SpotNote[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [read, setRead] = useState<Read | null>(null)
  const [busy, setBusy] = useState<'' | 'read' | 'cut' | 'voice' | 'undo'>('')
  const [rec, setRec] = useState(false)
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const loaded = useRef('')

  // Notes that weren't sent yet survive leaving the page, on this device and without their pictures.
  useEffect(() => {
    loaded.current = ''
    try {
      const have = JSON.parse(localStorage.getItem(storeKey(plan.variantId)) ?? '[]') as SpotNote[]
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(have) && have.length) setNotes(have.filter((x) => typeof x?.at === 'number' && typeof x?.text === 'string').slice(0, MAX_SPOTS).map((x) => ({ id: String(x.id), at: x.at, box: x.box ?? null, text: x.text, picture: null })))
    } catch { /* nothing kept */ }
    loaded.current = plan.variantId
  }, [plan.variantId])
  useEffect(() => {
    if (loaded.current !== plan.variantId) return
    try { if (notes.length) localStorage.setItem(storeKey(plan.variantId), JSON.stringify(notes.map((n) => ({ ...n, picture: null })))); else localStorage.removeItem(storeKey(plan.variantId)) } catch { /* no room: they live as long as the page */ }
  }, [notes, plan.variantId])
  useEffect(() => () => { if (recorder.current?.state === 'recording') recorder.current.stop() }, [])

  const say = (code: string) => (({ order_running: t.running, order_rendering: t.recutting, plan_changed: t.spChanged, order_busy: t.busy, mic_denied: t.spNoMic, recording_too_short: t.spTooShort, last_sentence: t.spLast }) as Record<string, string>)[code] ?? t.spFailed
  const picture = (d: { at: number; box: SpotBox | null }, put: (p: string) => void) => { if (plan.video) void takePicture(plan.video, d.at, d.box).then((p) => { if (p) put(p) }) }
  const full = notes.length >= MAX_SPOTS

  function begin(at?: number, text = '') {
    if (full || !plan.editable) return
    const v = video()
    if (v) { v.pause(); if (at !== undefined) v.currentTime = at }
    setError(''); setDraft({ at: at ?? v?.currentTime ?? 0, box: null, text, picture: null })
    if (at !== undefined) v?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  function move(by: number) {
    setDraft((d) => { if (!d) return d; const at = clamp(d.at + by, 0, Math.max(0, plan.duration - 0.05)); const v = video(); if (v) v.currentTime = at; return { ...d, at, picture: null } })
  }
  const place = (box: SpotBox | null) => setDraft((d) => (d ? { ...d, box, picture: null } : d))
  const write = (text: string) => setDraft((d) => (d ? { ...d, text: text.slice(0, 500) } : d))
  function keep() {
    if (!draft?.text.trim()) return
    if (recorder.current?.state === 'recording') recorder.current.stop()
    const id = crypto.randomUUID(), n: SpotNote = { ...draft, id, text: draft.text.trim() }
    setNotes((l) => [...l, n].sort((a, b) => a.at - b.at)); setDraft(null); setRead(null)
    picture(n, (p) => setNotes((l) => l.map((x) => (x.id === id ? { ...x, picture: p } : x))))
  }
  const drop = (id: string) => { setNotes((l) => l.filter((x) => x.id !== id)); setRead(null) }
  function again(id: string) {
    const n = notes.find((x) => x.id === id)
    if (!n) return
    drop(id); setDraft({ at: n.at, box: n.box, text: n.text, picture: n.picture })
    const v = video(); if (v) { v.pause(); v.currentTime = n.at }
  }

  async function voice() {
    if (rec) { recorder.current?.stop(); return }
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const type = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : ''
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks: Blob[] = []
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      r.onstop = async () => {
        stream.getTracks().forEach((x) => x.stop()); setRec(false); setBusy('voice')
        try {
          const blob = new Blob(chunks, { type: r.mimeType || type || 'audio/webm' })
          const res = await fetch('/api/orders/voice', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob })
          const out = (await res.json().catch(() => ({}))) as { text?: string; error?: string }
          if (!res.ok) throw new Error(out.error ?? 'failed')
          if (out.text) setDraft((d) => (d ? { ...d, text: `${d.text ? `${d.text.trim()} ` : ''}${out.text}`.slice(0, 500) } : d))
        } catch (e) { setError(say(e instanceof Error ? e.message : '')) } finally { setBusy('') }
      }
      recorder.current = r; r.start(); setRec(true)
      setTimeout(() => { if (r.state === 'recording') r.stop() }, 60000)
    } catch { setError(say('mic_denied')) }
  }

  async function show() {
    if (!notes.length) return
    setBusy('read'); setError(''); setRead(null)
    try {
      // A note from an earlier visit has no picture yet: it gets one now.
      const ready = await Promise.all(notes.map(async (n) => (n.picture || !plan.video ? n : { ...n, picture: await takePicture(plan.video, n.at, n.box) })))
      setNotes(ready)
      const res = await fetch('/api/orders/spots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ variantId: plan.variantId, lang, spots: ready.map(({ at, box, text, picture: p }) => ({ at, box, text, picture: p })) }) })
      const out = (await res.json().catch(() => ({}))) as { stamp?: string; notes?: ReadSpot[]; error?: string }
      if (!res.ok || !out.stamp || !out.notes) throw new Error(out.error ?? 'failed')
      setRead({ stamp: out.stamp, notes: out.notes, off: [] })
    } catch (e) { const code = e instanceof Error ? e.message : ''; setError(say(code)); if (code === 'plan_changed') router.refresh() } finally { setBusy('') }
  }
  const toggle = (key: string) => setRead((r) => (r ? { ...r, off: r.off.includes(key) ? r.off.filter((x) => x !== key) : [...r.off, key] } : r))
  const chosen = read ? read.notes.flatMap((n, i) => n.changes.filter((_, j) => !read.off.includes(`${i}-${j}`))) : []
  async function cut() {
    if (!read || !chosen.length) return
    setBusy('cut'); setError('')
    try {
      const r = await cutSpotsAction(plan.variantId, read.stamp, chosen)
      if (r.ok) { setNotes([]); setRead(null) } else { setError(say(r.code)); if (r.code === 'plan_changed') setRead(null) }
      router.refresh()
    } catch { setError(say('')) } finally { setBusy('') }
  }
  async function undo(change: SpotChange) {
    setBusy('undo'); setError('')
    try { const r = await undoSpotAction(plan.variantId, change); if (!r.ok) setError(say(r.code)); setRead(null); router.refresh() } catch { setError(say('')) } finally { setBusy('') }
  }
  return { notes, draft, read, busy, rec, error, full, chosen, begin, move, place, write, keep, cancel: () => { if (recorder.current?.state === 'recording') recorder.current.stop(); setDraft(null) }, drop, again, voice, show, toggle, cut, undo }
}
export type Spots = ReturnType<typeof useSpots>

/** Lies over the stopped video while a place is marked: a tap sets a frame around the finger, pulling draws one. */
export function SpotMark({ spots, t }: { spots: Spots; t: T }) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const [live, setLive] = useState<SpotBox | null>(null)
  const { draft } = spots
  if (!draft) return null
  const at = (e: Pointer) => { const r = e.currentTarget.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) } }
  const span = (a: { x: number; y: number }, b: { x: number; y: number }): SpotBox => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })
  const box = live ?? draft.box
  return (
    <div className={`sp-mark${box ? ' has' : ''}`} aria-label={t.spMarkHint}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); start.current = at(e); setLive(null) }}
      onPointerMove={(e) => { if (start.current) setLive(span(start.current, at(e))) }}
      onPointerCancel={() => { start.current = null; setLive(null) }}
      onPointerUp={(e) => {
        const a = start.current
        if (!a) return
        const b = span(a, at(e))
        start.current = null; setLive(null)
        spots.place(b.w < 0.04 && b.h < 0.04 ? { x: clamp(a.x - 0.16, 0, 0.68), y: clamp(a.y - 0.08, 0, 0.84), w: 0.32, h: 0.16 } : b)
        // On a phone the note sits below the video: once the place is marked, the page moves on to it.
        if (window.matchMedia('(max-width:900px)').matches) requestAnimationFrame(() => document.querySelector('.sp-write')?.scrollIntoView({ block: 'end', behavior: 'smooth' }))
      }}>
      {box ? <span className="sp-box" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} /> : <p>{t.spMarkHint}</p>}
      <span className="sp-tc">{clock(draft.at)}</span>
    </div>
  )
}

/** The button under the video that stops it and starts a note at this second. */
export function SpotButton({ spots, plan, t }: { spots: Spots; plan: Bildplan; t: T }) {
  if (spots.draft) return <button type="button" className="sp-start on" onClick={spots.cancel}>{ICON.x}{t.cancel}</button>
  return <button type="button" className="sp-start" disabled={!plan.editable || spots.full || !!spots.busy} onClick={() => spots.begin()}>{ICON.mark}{t.spStart}</button>
}

function Thumb({ p, at }: { p: string | null; at: number }) {
  return <span className="sp-thumb">{p ? <img src={`data:image/jpeg;base64,${p}`} alt="" /> : <i aria-hidden="true">{ICON.mark}</i>}<b>{clock(at)}</b></span>
}

const undoOf = (e: PlanEdit): SpotChange => (e.kind === 'cut' ? { do: 'back', keep: e.keep } : e.kind === 'music' ? { do: 'music', keep: e.keep, level: 'normal' } : e.kind === 'spell' ? { do: 'unspell', w: e.w, to: e.to } : { do: 'title', text: e.was })

/** Notes on places of the video: how it works, the note being written, the notes so far, what the director understood, and what notes changed before. */
export function SpotPanel({ spots, plan, t }: { spots: Spots; plan: Bildplan; t: T }) {
  const { draft, notes, read, busy, error } = spots
  const field = useRef<HTMLTextAreaElement>(null)
  const pic = draft ? plan.rows.find((r) => draft.at >= r.at - 0.1 && draft.at < r.to + 0.1) : undefined
  const ideas = [...(pic ? [t.spIdeaPicOut, ...(pic.alts.length ? [t.spIdeaPicSwap] : [])] : [t.spIdeaCloser]), t.spIdeaCut, ...(plan.spots.music ? [t.spIdeaMusic] : [])].map((x) => ({ name: x, text: x })).concat(plan.spots.captions ? [{ name: t.spIdeaSpellName, text: t.spIdeaSpell }] : [])
  const nothing = read && !read.notes.some((n) => n.changes.length)
  const editText = (e: PlanEdit): ReactNode => (e.kind === 'cut' ? fill(t.spEd_cut, { x: short(e.text, 90) }) : e.kind === 'music' ? fill(t[`spEd_music_${e.level}`], { x: short(e.text, 90) }) : e.kind === 'spell' ? fill(t.spEd_spell, { w: e.w, to: e.to }) : e.now ? fill(t.spEd_title, { x: e.now }) : t.spEd_titleOut)
  return (
    <section className="sp" id="stellen" aria-labelledby="sp-h">
      <header className="sp-top"><span className="sp-seal" aria-hidden="true">{ICON.mark}</span><div><h2 id="sp-h">{t.spTitle}</h2><p>{t.spLead}</p></div></header>

      {!draft && !notes.length && !plan.rendering && (
        <ol className="sp-how"><li><b>1</b>{t.spHow1}</li><li><b>2</b>{t.spHow2}</li><li><b>3</b>{t.spHow3}</li></ol>
      )}

      {draft && (
        <form className="sp-write" onSubmit={(e) => { e.preventDefault(); spots.keep() }}>
          <div className="sp-place">
            <button type="button" className="sp-step" onClick={() => spots.move(-0.5)} aria-label={t.spEarlier}>−</button>
            <b>{clock(draft.at)}<small>,{Math.floor((draft.at % 1) * 10)}</small></b>
            <button type="button" className="sp-step" onClick={() => spots.move(0.5)} aria-label={t.spLater}>+</button>
            <button type="button" className={`sp-whole${draft.box ? '' : ' on'}`} aria-pressed={!draft.box} onClick={() => spots.place(null)}>{t.spWhole}</button>
            {draft.box && <span className="sp-set">{ICON.tick}{t.spFramed}</span>}
          </div>
          <label htmlFor="sp-text">{t.spAsk}</label>
          <textarea id="sp-text" ref={field} rows={2} maxLength={500} value={draft.text} placeholder={t.spPlaceholder} onChange={(e) => spots.write(e.target.value)} />
          <div className="sp-ideas">{ideas.map((x) => <button key={x.name} type="button" className="gl-idea" aria-pressed={draft.text === x.text} onClick={() => { spots.write(x.text); field.current?.focus() }}>{x.name}</button>)}</div>
          <div className="sp-row">
            <button type="submit" className="btn primary" disabled={!draft.text.trim() || busy === 'voice'}>{t.spKeep}</button>
            <button type="button" className={`sp-mic${spots.rec ? ' rec' : ''}`} aria-pressed={spots.rec} disabled={busy === 'voice'} onClick={spots.voice}><i>{spots.rec ? ICON.stop : ICON.mic}</i>{spots.rec ? t.spListening : busy === 'voice' ? t.spWriting : t.spSpeak}</button>
          </div>
        </form>
      )}

      {notes.length > 0 && (
        <ol className="sp-notes">
          {notes.map((n, i) => {
            const r = read?.notes[i]
            return (
              <li key={n.id} className={r ? (r.changes.length ? 'got' : 'ask') : ''}>
                <button type="button" className="sp-jump" aria-label={fill(t.checkJump, { t: clock(n.at) })} onClick={() => { const v = video(); if (v) { v.pause(); v.currentTime = n.at; v.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } }}><Thumb p={n.picture} at={n.at} /></button>
                <div className="sp-said">
                  <p>„{n.text}“</p>
                  {r && r.changes.map((c, j) => { const key = `${i}-${j}`, on = !read!.off.includes(key); return <button key={key} type="button" className={`sp-do${on ? '' : ' off'}`} aria-pressed={on} disabled={!!busy} onClick={() => spots.toggle(key)}><i aria-hidden="true">{on ? ICON.tick : ICON.x}</i><span>{sayChange(c, plan, t)}</span></button> })}
                  {r?.cannot && <p className="sp-cannot"><i aria-hidden="true">{ICON.ask}</i><span>{r.cannot}</span></p>}
                  {r && !r.cannot && (r.lost || !r.changes.length) && <p className="sp-cannot"><i aria-hidden="true">{ICON.ask}</i><span>{t.spLost}</span></p>}
                </div>
                <div className="sp-tools">
                  <button type="button" disabled={!!busy || !!draft} onClick={() => spots.again(n.id)}>{t.spEdit}</button>
                  <button type="button" className="x" aria-label={fill(t.spDrop, { t: clock(n.at) })} disabled={!!busy} onClick={() => spots.drop(n.id)}>{ICON.x}</button>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {plan.rendering && <p className="sp-running" role="status"><i aria-hidden="true" />{t.spSent}</p>}
      {error && <p className="sp-error" role="alert">{error}</p>}
      {notes.length > 0 && !draft && (
        <div className="sp-go">
          {!read ? (
            <>
              <button type="button" className="btn primary" disabled={!!busy || !plan.editable} aria-busy={busy === 'read'} onClick={spots.show}>{busy === 'read' ? t.spReading : notes.length === 1 ? t.spShow1 : fill(t.spShow, { n: notes.length })}</button>
              <small>{busy === 'read' ? t.spReadingHint : t.spShowHint}</small>
            </>
          ) : nothing ? <small>{t.spNothing}</small> : (
            <>
              <button type="button" className="btn primary" disabled={!!busy || !spots.chosen.length} aria-busy={busy === 'cut'} onClick={spots.cut}>{busy === 'cut' ? t.spCutting : t.spCut}</button>
              <small>{plan.spots.versions > 1 ? fill(t.spCutHintAll, { n: plan.spots.versions }) : t.spCutHint}</small>
            </>
          )}
        </div>
      )}

      {plan.edits.length > 0 && (
        <div className="sp-edits">
          <h3>{t.spEdits}</h3>
          <ul>{plan.edits.map((e) => <li key={`${e.kind}-${'keep' in e ? e.keep : e.kind === 'spell' ? e.w + e.to : ''}`}>{'at' in e ? <b>{clock(e.at)}</b> : null}<span>{editText(e)}</span><button type="button" disabled={!!busy || !plan.editable} onClick={() => spots.undo(undoOf(e))}>{t.spUndo}</button></li>)}</ul>
        </div>
      )}
    </section>
  )
}
