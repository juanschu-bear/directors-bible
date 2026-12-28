'use client'

import Link from 'next/link'
import { useState } from 'react'
import { SubmitButton } from '@/components/SubmitButton'
import { approve, posted, remove, unfix } from '@/app/[lang]/gallery/actions'
import { PLATFORMS } from '@/lib/variants-validation'
import type { GalleryVariant } from '@/lib/variants'
import { WISH_EVENT, type VideoWish } from '@/lib/orders/wish'

type T = Record<string, string>
type Status = GalleryVariant['status']
const STATUS: Record<Status, string> = { new: 's-prompt', approved: 's-frei', posted: 's-pruefung', fix: 's-wunsch' }
const PLATFORM_NAME: Record<(typeof PLATFORMS)[number], string> = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', linkedin: 'LinkedIn', x: 'X', other: '…' }
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/** What people most often want from a finished video: 1 tap writes the wish, the wish stays theirs to change. */
const ideasOf = (v: GalleryVariant, t: T) => [
  [t.ideaClips, t.ideaClipsWish], [t.ideaShort, t.ideaShortWish],
  v.format === '9:16' ? [t.ideaWide, t.ideaWideWish] : [t.ideaTall, t.ideaTallWish], [t.ideaWords, t.ideaWordsWish],
] as const


/** What the director found when he checked this video himself; with a picture plan it leads there, where every finding stands on its second. */
function CheckLine({ check, href, t }: { check: NonNullable<GalleryVariant['check']>; href: string | null; t: T }) {
  const text = check.state === 'serious' ? t.checkSerious : check.n === 0 ? t.checkOk : check.n === 1 ? t.checkNote1 : t.checkNotes.replace('{n}', String(check.n))
  const icon = <svg viewBox="0 0 24 24" aria-hidden="true"><path d={check.state === 'ok' ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 7v6M12 16.6v.4'} /></svg>
  return <p className="gl-checkrow">{href && check.state !== 'ok' ? <Link className={`gl-check ${check.state}`} href={href}>{icon}{text}</Link> : <span className={`gl-check ${check.state}`}>{icon}{text}</span>}</p>
}

function Card({ v, t, lang, onWish }: { v: GalleryVariant; t: T; lang: string; onWish: (v: GalleryVariant, wish: string, fromNote?: boolean) => void }) {
  const [playing, setPlaying] = useState(false)
  const [panel, setPanel] = useState<'posted' | null>(null)
  const [wish, setWish] = useState('')
  const label = { new: t.stNew, approved: t.stApproved, posted: t.stPosted, fix: t.stFix }[v.status]
  const where = v.posted.map((p) => [PLATFORM_NAME[p.platform] === '…' ? t.other : PLATFORM_NAME[p.platform], p.account].filter(Boolean).join(' ')).join(', ')
  return (
    <article className={`gl-card st-${v.status}`} id={`v-${v.id}`}>
      <div className={`gl-poster f-${v.format.replace(':', 'x')}`}>
        {playing && v.url ? (
          <video src={v.url} poster={v.thumbUrl ?? undefined} controls autoPlay playsInline />
        ) : (
          <button type="button" className="gl-open" onClick={() => setPlaying(true)} aria-label={`${t.play}: ${v.title}`} disabled={!v.url}>
            {v.thumbUrl && <img src={v.thumbUrl} alt="" loading="lazy" />}
            <span className="gl-play" aria-hidden="true"></span>
            <span className="gl-dur">{clock(v.duration)}</span>
          </button>
        )}
      </div>
      <div className="gl-body">
        <h3>{v.title}</h3>
        <p className="gl-tags">
          <span className={v.musicLabel ? 'k-music' : undefined}>{v.musicLabel || t.noMusic}</span>
          {(v.subtitles === 'words' || v.subtitles === 'sentences') && <span className="k-voice">{v.subtitles === 'words' ? t.subWords : t.subSentences}</span>}
        </p>
        <span className={`chip ${STATUS[v.status]}`}>{label}</span>
        {v.check && <CheckLine check={v.check} href={v.bildplan ? `/${lang}/gallery/plan/${v.id}` : null} t={t} />}
        {v.status === 'new' && v.fixedNote && <p className="gl-where">{t.fixedWas.replace('{x}', v.fixedNote)}</p>}
        {v.status === 'posted' && where && <p className="gl-where">{t.postedOn} <b>{where}</b></p>}
        {/* 1 sentence is the way from every video to the next one: the director reads it and shows what he understood before anything runs. */}
        {v.status === 'fix' && v.fixNote ? (
          <div className="gl-wish open">
            <span className="gl-wish-cap">{t.wishYours}</span>
            <p className="gl-wish-note">{v.fixNote}</p>
            <div className="gl-wish-row">
              <button type="button" className="btn primary" onClick={() => onWish(v, v.fixNote!, true)}>{t.wishGive}</button>
              <form action={unfix.bind(null, v.id)}><SubmitButton className="gl-link">{t.fixWithdraw}</SubmitButton></form>
            </div>
          </div>
        ) : (
          <form className="gl-wish" onSubmit={(e) => { e.preventDefault(); if (wish.trim()) onWish(v, wish.trim()) }}>
            <label htmlFor={`wish-${v.id}`}>{t.wishLabel}</label>
            <textarea id={`wish-${v.id}`} value={wish} onChange={(e) => setWish(e.target.value)} maxLength={500} rows={1} placeholder={t.wishPlaceholder} />
            <div className="gl-ideas">{ideasOf(v, t).map(([name, text]) => <button key={name} type="button" className="gl-idea" aria-pressed={wish === text} onClick={() => setWish(text)}>{name}</button>)}</div>
            <div className="gl-wish-row">
              <button type="submit" className="btn primary" disabled={!wish.trim()}>{t.wishSend}</button>
              <small>{t.wishHint}</small>
            </div>
          </form>
        )}

        <div className="gl-act">
          {v.status === 'new' && <form action={approve.bind(null, v.id)}><SubmitButton className="btn primary">{t.approve}</SubmitButton></form>}
          {(v.status === 'approved' || v.status === 'posted') && v.url && <a className={`btn ${v.status === 'approved' ? 'primary' : 'ghost'}`} href={v.url} download={`${v.title}.mp4`}>{t.download}</a>}
          {(v.status === 'approved' || v.status === 'posted') && <button type="button" className="btn ghost" aria-expanded={panel === 'posted'} onClick={() => setPanel(panel === 'posted' ? null : 'posted')}>{t.posted}</button>}
          {v.bildplan && <Link className="btn ghost gl-spot" href={`/${lang}/gallery/plan/${v.id}#stellen`}>{t.spotLink}</Link>}
          {v.bildplan && <Link className="btn ghost" href={`/${lang}/gallery/plan/${v.id}`}>{t.planLink}</Link>}
        </div>

        {panel === 'posted' && (
          <form className="gl-form" action={async (f) => { await posted(v.id, f); setPanel(null) }}>
            <label className="sr-only" htmlFor={`pf-${v.id}`}>{t.platform}</label>
            <select id={`pf-${v.id}`} name="platform" defaultValue={v.format === '16:9' ? 'youtube' : 'tiktok'}>
              {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_NAME[p] === '…' ? t.other : PLATFORM_NAME[p]}</option>)}
            </select>
            <label className="sr-only" htmlFor={`ac-${v.id}`}>{t.account}</label>
            <input id={`ac-${v.id}`} name="account" maxLength={80} placeholder={t.account} />
            <SubmitButton className="btn primary">{t.postedSave}</SubmitButton>
          </form>
        )}
        <form className="gl-remove" action={remove.bind(null, v.id)}><SubmitButton className="gl-link">{t.remove}</SubmitButton></form>
      </div>
    </article>
  )
}

export function GalleryBoard({ variants, t, lang }: { variants: GalleryVariant[]; t: T; lang: string }) {
  // The order window in the page frame takes it from here: it opens with this video and the wish.
  const onWish = (v: GalleryVariant, wish: string, fromNote = false) => window.dispatchEvent(new CustomEvent<VideoWish>(WISH_EVENT, { detail: { variantId: v.id, wish, fromNote } }))
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [hook, setHook] = useState('all')
  const hooks = [...new Set(variants.map((v) => v.hook).filter(Boolean))]
  const shown = variants.filter((v) => (status === 'all' || v.status === status) && (hook === 'all' || v.hook === hook))
  const count = (s: Status) => variants.filter((v) => v.status === s).length
  const groups = [
    { format: '16:9', title: t.fWide, note: t.wideNote, cls: 'wide' },
    { format: '9:16', title: t.fTall, note: t.tallNote, cls: 'tall' },
    { format: '1:1', title: t.fSquare, note: t.squareNote, cls: 'square' },
  ] as const
  const chip = <V extends string>(value: V, current: V, set: (v: V) => void, text: string) => (
    <button key={value} type="button" className="vc-chip" data-v={value} aria-pressed={current === value} onClick={() => set(value)}>{text}</button>
  )
  return (
    <>
      <div className="vc-filters">
        <div className="vc-row">
          <span className="vc-cap">{t.show}</span>
          {chip<Status | 'all'>('all', status, setStatus, `${t.fAll} ${variants.length}`)}
          {chip<Status | 'all'>('new', status, setStatus, `${t.stNew} ${count('new')}`)}
          {chip<Status | 'all'>('approved', status, setStatus, `${t.stApproved} ${count('approved')}`)}
          {chip<Status | 'all'>('posted', status, setStatus, `${t.stPosted} ${count('posted')}`)}
          {chip<Status | 'all'>('fix', status, setStatus, `${t.stFix} ${count('fix')}`)}
        </div>
        {hooks.length > 1 && (
          <div className="vc-row">
            <span className="vc-cap">{t.oHook}</span>
            {chip('all', hook, setHook, t.fAll)}
            {hooks.map((h) => chip(h, hook, setHook, h))}
          </div>
        )}
      </div>
      {shown.length === 0 && <p className="gl-empty">{variants.length === 0 ? t.empty : t.emptyFilter}</p>}
      {groups.map((g) => {
        const items = shown.filter((v) => v.format === g.format)
        if (items.length === 0) return null
        return (
          <section key={g.format}>
            <div className="gl-fmt"><i className={`gl-ar ${g.cls}`} aria-hidden="true"></i><h3>{g.title}</h3><span>{g.note}</span></div>
            <div className={`gl-grid ${g.cls}`}>{items.map((v) => <Card key={v.id} v={v} t={t} lang={lang} onWish={onWish} />)}</div>
          </section>
        )
      })}
    </>
  )
}
