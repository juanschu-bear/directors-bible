import type { CSSProperties } from 'react'
import { clock, mixPath, say, type CutState, type Lang } from '@/lib/cut-events'
import { CREW, type ActText, type Director, type Lane, type Role, type Spot, type Walk } from '@/lib/cut-crew'

export type CrewLabels = { title: string; working: string; idle: string; shelf: string; names: Record<Role, string>; acts: Record<string, string> }

/** The table in pixels from its top edge: where each strip lies and how high it is. The directors stand on the lower edge of their strip. */
const STRIP: Record<Lane, [top: number, height: number]> = { pic: [26, 78], sound: [112, 16], voice: [138, 46], music: [194, 46], caps: [250, 42], fx: [302, 36] }
const TABLE_H = 356
const feet = (at: Spot) => (at.lane === 'shelf' ? -52 : STRIP[at.lane][0] + STRIP[at.lane][1] * .86)
/** Across the table in hundredths of its width; the strips leave 3 at each side. */
const across = (at: Spot) => 3 + at.x * 94
const POSE: Record<Role, string> = { runner: 'stand', cut: 'work', voice: 'look', music: 'call', caps: 'call', fx: 'work', check: 'look' }
const pct = (part: number, whole: number) => `${(whole > 0 ? Math.max(0, Math.min(1, part / whole)) * 100 : 0).toFixed(3)}%`
const bg = (url: string | null): CSSProperties | undefined => (url ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined)
const fill = (s: string, v: Record<string, string | number> = {}) => Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)
const actText = (a: ActText | null, lang: Lang, acts: Record<string, string>) => (!a ? '' : 'txt' in a ? say(a.txt, lang) : fill(acts[a.key] ?? '', a.v))

/** 1 director: a small figure of light with a cap and a headset. Legs and arms are joints, so he can walk. */
function Figure({ role, pose }: { role: Role; pose: string }) {
  const g = `dcx-g-${role}`
  return (
    <svg className={`dcx-fig p-${pose}`} viewBox="0 0 96 120" aria-hidden="true">
      <defs><linearGradient id={g} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--c)" /><stop offset="1" stopColor="color-mix(in srgb,var(--c) 70%,var(--dcx-floor))" /></linearGradient></defs>
      <ellipse className="dcx-shade" cx="40" cy="114" rx="19" ry="4" />
      <g className="dcx-body" fill={`url(#${g})`}>
        <rect className="dcx-leg a" x="32.4" y="74" width="7.6" height="38" rx="3.8" />
        <rect className="dcx-leg b" x="40.2" y="74" width="7.6" height="38" rx="3.8" />
        <g className="dcx-up">
          <rect className="dcx-arm b" x="26.6" y="48" width="6.6" height="27" rx="3.3" />
          <path d="M27 80 Q24 47 40 44 Q56 47 53 80 Z" />
          <circle cx="40" cy="30" r="11" />
          <path className="dcx-dark" d="M27.5 27 Q40 9 52.5 27 L60 29.5 L59 32.5 L27.5 31 Z" />
          <rect className="dcx-dark" x="25.5" y="27" width="5.5" height="10" rx="2.6" />
          <g className="dcx-arm a">
            <rect x="46.8" y="48" width="6.6" height="27" rx="3.3" />
            {pose === 'call' && <path className="dcx-dark" d="M47 73 L53 73 L60 92 L40 92 Z" />}
          </g>
        </g>
      </g>
    </svg>
  )
}

type TableProps = { s: CutState; crew: Director[]; last: Role | null; trail: Walk[]; head: number | null; total: number; beat: number; lang: Lang; lanes: string[]; t: CrewLabels; musicLabel: string; sweep: number | null }

/** The recording as it came in, before the film has a length: every pause is marked and then cut out, and what is left closes up. */
function RawVoice({ s }: { s: CutState }) {
  const v = s.voice!, n = v.peaks.length, ends = s.sentences.map((x, i) => [x.t, s.sentences[i + 1]?.t ?? v.duration, x.use] as const)
  return (
    <div className="dcx-raw" style={{ '--n': n } as CSSProperties}>
      {v.peaks.map((h, i) => {
        const at = ((i + .5) / n) * v.duration, g = s.gaps.findIndex(([a, b]) => at >= a && at < b)
        const use = ends.find(([a, b]) => at >= a && at < b)?.[2] ?? null
        const cls = g >= 0 ? (s.tightened !== null || s.gone.includes(g) ? 'v-cut' : 'v-gap') : use === 0 ? 'v-drop' : use === 2 ? 'v-open' : undefined
        return <i key={i} className={cls} style={{ height: `${Math.round(22 + h * 78)}%` }} />
      })}
    </div>
  )
}
/** The cutting table: 6 strips of the film, and the directors who work on them. */
export function CutTable({ s, crew, last, trail, head, total, beat, lang, lanes, t, musicLabel, sweep }: TableProps) {
  const strip = (lane: Lane): CSSProperties => ({ top: STRIP[lane][0], height: STRIP[lane][1] })
  // Only the 2 who worked last say what they did; with all 7 talking nobody could read the table.
  const talking = crew.map((p) => p.seq).sort((a, b) => b - a).slice(0, 2).filter((n) => n > 0)
  return (
    <div className="dcx-room">
      <div className="dcx-table" style={{ height: TABLE_H }}>
        {beat > 0 && <div className={`dcx-beats${s.snapped ? ' snapped' : ''}`} style={{ backgroundImage: `repeating-linear-gradient(90deg,var(--k-music) 0 1px,transparent 1px ${beat.toFixed(4)}%)` }}></div>}
        <div className="dcx-strip film lk-pic" style={strip('pic')}><span>{lanes[0]}</span><div className={`dcx-in${s.snapped ? ' snap' : ''}`}>
          {s.pic.map((b, i) => <i key={i} className={`dc-bk${b.frame ? '' : ' card'}${b.mark ? ` ${b.mark}` : ''}${head !== null && head >= b.at && head < b.at + b.dur ? ' hot' : ''}`} style={{ left: pct(b.at, total), width: pct(b.dur, total), ...bg(b.frame) }}>{!b.frame && b.card && <s>{b.card.trim().slice(0, 1)}</s>}</i>)}
        </div></div>
        <div className="dcx-strip thin lk-sound" style={strip('sound')}><span>{lanes[1]}</span><div className="dcx-in">
          {s.sound.map((b, i) => <i key={i} className="dc-bk spk" style={{ left: pct(b.at, total), width: pct(b.dur, total) }} />)}
        </div></div>
        <div className="dcx-strip lk-voice" style={strip('voice')}><span>{lanes[2]}</span><div className="dcx-in">
          {s.voice && s.duration === 0 && <RawVoice s={s} />}
          {s.narr.map((b, i) => <i key={i} className="dc-bk voi" style={{ left: pct(b.at, total), width: pct(b.dur, total) }} />)}
        </div></div>
        <div className="dcx-strip lk-music" style={strip('music')}><span>{lanes[3]}</span><div className="dcx-in">
          {s.mix.length > 0 && <svg className="dc-env" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d={mixPath(s.mix, total)} /></svg>}
          {musicLabel && <em className="dcx-mus">{musicLabel}</em>}
          {s.peak && <b className="dcx-peak" style={{ left: pct(s.peak.t, total) }}></b>}
        </div></div>
        <div className="dcx-strip lk-caps" style={strip('caps')}><span>{lanes[4]}</span><div className="dcx-in">
          {s.caps.map((c, i) => {
            // A caption has room until the next one begins, so a full strip stays readable.
            const end = c.at / total > .8, next = Math.min(total, ...s.caps.filter((x) => x.at > c.at).map((x) => x.at))
            return <b key={i} className={`dcx-tag${end ? ' end' : ''}${c.behind ? ' behind' : ''}`} style={{ left: pct(c.at, total), maxWidth: end ? undefined : `calc(${pct(next - c.at, total)} - 3px)` }}>{say(c.text, lang)}</b>
          })}
        </div></div>
        <div className="dcx-strip lk-fx" style={strip('fx')}><span>{lanes[5]}</span><div className="dcx-in">
          {s.fx.map((f, i) => <i key={i} className="dcx-hit" style={{ left: pct(f.at, total) }} title={say(f.label, lang)} />)}
        </div></div>
        {sweep !== null && <div className="dcx-sweep"><b key={sweep}></b></div>}
        {head !== null && sweep === null && <div className="dcx-now" style={{ '--x': 3 + Math.max(0, Math.min(1, head / total)) * 94 } as CSSProperties}><b>{clock(head)}</b></div>}

        <svg className="dcx-tails" aria-hidden="true">
          {trail.map((p) => {
            const a = [across(p.from), feet(p.from)], b = [across(p.at), feet(p.at)], id = `dcx-t-${p.seq}`
            return (
              <g key={p.seq} className={`dcx-tail r-${p.role}`}>
                <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={`${a[0]}%`} y1={a[1]} x2={`${b[0]}%`} y2={b[1]}><stop offset="0" stopColor="var(--c)" stopOpacity="0" /><stop offset=".55" stopColor="var(--c)" stopOpacity=".55" /><stop offset="1" stopColor="var(--c)" /></linearGradient></defs>
                {['wide', 'core', 'dots'].map((k) => <line key={k} className={k} pathLength={k === 'dots' ? undefined : 1} x1={`${a[0]}%`} y1={a[1]} x2={`${b[0]}%`} y2={b[1]} stroke={k === 'dots' ? undefined : `url(#${id})`} />)}
              </g>
            )
          })}
        </svg>
        {crew.filter((p) => p.seq > 0).map((p) => <i key={`${p.role}-${p.seq}`} className={`dcx-ring r-${p.role}`} style={{ '--x': across(p.at), '--y': feet(p.at) } as CSSProperties}></i>)}

        {crew.map((p) => {
          const moved = p.seq > 0 && (p.from.lane !== p.at.lane || p.from.x !== p.at.x), y = feet(p.at), text = talking.includes(p.seq) ? actText(p.text, lang, t.acts) : ''
          const dir = p.at.x < p.from.x ? -1 : 1
          return (
            <div key={p.role} className={`dcx-crew r-${p.role}${p.seq === 0 ? ' idle' : ''}${p.role === last ? ' on' : ''}`} style={{ '--x': across(p.at), '--y': y, '--dir': dir, zIndex: Math.round(y) + 100 } as CSSProperties}>
              <i className="dcx-glow"></i>
              <span key={p.seq} className={moved ? 'dcx-walk' : undefined}><Figure role={p.role} pose={p.carry ? 'carry' : POSE[p.role]} /></span>
              {p.carry && <i key={p.seq} className="dcx-carry" style={bg(p.carry)}></i>}
              <span className={`dcx-say${p.at.x > .68 ? ' l' : ''}`}><b>{t.names[p.role]}</b>{text && <em key={p.seq}>{text}</em>}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Who is at the table, and the last thing each of them did. */
export function CrewPanel({ crew, last, lang, t }: { crew: Director[]; last: Role | null; lang: Lang; t: CrewLabels }) {
  const busy = crew.filter((p) => p.seq > 0).length
  return (
    <div className="dc-glass dcx-who">
      <div className="dcx-head"><b>{t.title}</b><span>{fill(t.working, { n: busy })}</span></div>
      <ul>
        {CREW.map((role) => {
          const p = crew.find((x) => x.role === role)!
          return (
            <li key={role} className={`r-${role}${p.seq === 0 ? ' idle' : ''}${role === last ? ' on' : ''}`} aria-current={role === last ? 'true' : undefined}>
              <i>{t.names[role].slice(0, 1)}</i>
              <p><b>{t.names[role]}</b><span>{p.seq === 0 ? t.idle : actText(p.text, lang, t.acts)}</span></p>
              <u>{p.done > 0 ? p.done : ''}</u>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
