/**
 * The way a film takes through the platform: the overview, then 4 stations in the order of the work.
 * Kept free of React so the layout, the rail and the tests read the same list.
 */
export const STATIONS = [
  { key: 'ideas', tone: 'c-brass', items: ['inspiration', 'hooks', 'knowledge'] },
  { key: 'script', tone: 'c-teal', items: ['write', 'bible', 'world', 'prompts'] },
  { key: 'shoot', tone: 'c-coral', items: ['video', 'production', 'material'] },
  { key: 'cut', tone: 'c-slate', items: ['gallery', 'cut', 'toolbox', 'export'] },
] as const

export type StationKey = (typeof STATIONS)[number]['key']
export type StationItem = (typeof STATIONS)[number]['items'][number]
/** Pages that belong to no station: the overview is the film's home, the projects sit behind the film's name, the guide behind the question mark. */
export type MenuItem = StationItem | 'board' | 'projects' | 'guide'

/** The path of each entry below the language. The start page above all films lies at the language itself, the film's overview one step below. */
export const MENU_PATH: Record<MenuItem, string> = {
  board: '/film', projects: '/projects', guide: '/guide',
  inspiration: '/inspiration', hooks: '/hooks', knowledge: '/knowledge',
  write: '/write', bible: '/bible', world: '/world', prompts: '/prompts',
  video: '/video', production: '/production', material: '/material',
  gallery: '/gallery', cut: '/cut', toolbox: '/toolbox', export: '/export',
}

/** Which entry and station a path belongs to. Pages outside (account, login) belong to none. */
export function locate(pathname: string | null, lang: string): { item?: MenuItem; station?: StationKey; index?: number } {
  const here = (pathname ?? '').replace(/\/+$/, '')
  const base = `/${lang}`
  if (here !== base && here !== '' && !here.startsWith(base + '/')) return {}
  const rest = here === '' ? '' : here.slice(base.length)
  // A single shot is opened from the board and stays part of it.
  const item = rest === '/shots' || rest.startsWith('/shots/')
    ? 'board'
    : (Object.keys(MENU_PATH) as MenuItem[]).find((k) => rest === MENU_PATH[k] || rest.startsWith(MENU_PATH[k] + '/'))
  if (!item) return {}
  const index = STATIONS.findIndex((g) => (g.items as readonly string[]).includes(item))
  return index < 0 ? { item } : { item, station: STATIONS[index].key, index }
}

/** The start page: above all films, so it shows no film's stations. */
export const isStart = (pathname: string | null, lang: string) => (pathname ?? '').replace(/\/+$/, '') === `/${lang}`

/* ───────── Where the film stands ─────────
   Each station says how far it is, counted from the project itself. */
export type FilmCounts = {
  /** Ideas written from the videos shared for this project. */ ideas: number
  /** An idea was taken into the writing steps, or the writing was started without one. */ ideaTaken: boolean
  /** Writing steps approved, of 8. */ stages: number
  shots: number
  /** Shots whose image is approved. */ stills: number
  /** Shots whose clip is approved. */ clips: number
  /** Cuts lying in the gallery. */ variants: number
  /** A finished film was exported. */ exported: boolean
}
/** The rows a film's counts are made from, so the open film and the start page count the same way. */
export type FilmParts = { ideas: number; chains: number; stages: { stage: number | string; status: string }[]; shots: { stillStatus: string; clipStatus: string }[]; variants: number; exports: number }
export function countFilm(p: FilmParts): FilmCounts {
  return {
    ideas: p.ideas,
    ideaTaken: p.chains > 0 || p.stages.length > 0,
    stages: new Set(p.stages.filter((r) => r.status === 'approved').map((r) => r.stage)).size,
    shots: p.shots.length,
    stills: p.shots.filter((s) => s.stillStatus === 'frei').length,
    clips: p.shots.filter((s) => s.clipStatus === 'frei').length,
    variants: p.variants,
    exported: p.exports > 0,
  }
}
export type StationState = 'done' | 'open'
export type StationLabel =
  | { id: 'ideas'; n: number; taken: boolean } | { id: 'ideaTaken' } | { id: 'ideasOpen' }
  | { id: 'stages'; n: number } | { id: 'shots'; n: number }
  | { id: 'shoot'; stills: number; clips: number; n: number } | { id: 'shootWaits' }
  | { id: 'exported' } | { id: 'variants'; n: number } | { id: 'cutReady' } | { id: 'cutWaits' }
export type FilmStanding = { stations: Record<StationKey, { state: StationState; label: StationLabel }>; /** The first station that is not finished: where the film stands. */ current: StationKey | null; /** The page the next step is taken on. */ next: { item: MenuItem; id: 'findIdea' | 'writeScript' | 'approveStills' | 'makeClips' | 'cutFilm' } | null }

export function standing(c: FilmCounts): FilmStanding {
  // The script's result is the list of shots: a film that has shots has its script, however it was written.
  const scriptDone = c.stages >= 8 || c.shots > 0
  const ideasDone = c.ideaTaken || scriptDone
  const shootDone = c.shots > 0 && c.clips >= c.shots
  const stations: FilmStanding['stations'] = {
    ideas: { state: ideasDone ? 'done' : 'open', label: c.ideas > 0 ? { id: 'ideas', n: c.ideas, taken: c.ideaTaken } : ideasDone ? { id: 'ideaTaken' } : { id: 'ideasOpen' } },
    script: { state: scriptDone ? 'done' : 'open', label: c.stages >= 8 || c.shots === 0 ? { id: 'stages', n: Math.min(8, c.stages) } : { id: 'shots', n: c.shots } },
    shoot: { state: shootDone ? 'done' : 'open', label: c.shots > 0 ? { id: 'shoot', stills: c.stills, clips: c.clips, n: c.shots } : { id: 'shootWaits' } },
    cut: { state: c.exported ? 'done' : 'open', label: c.exported ? { id: 'exported' } : c.variants > 0 ? { id: 'variants', n: c.variants } : shootDone ? { id: 'cutReady' } : { id: 'cutWaits' } },
  }
  const current = STATIONS.map((s) => s.key).find((k) => stations[k].state !== 'done') ?? null
  const next: FilmStanding['next'] = current === 'ideas' ? { item: 'inspiration', id: 'findIdea' }
    : current === 'script' ? { item: 'write', id: 'writeScript' }
    : current === 'shoot' ? (c.stills < c.shots ? { item: 'board', id: 'approveStills' } : { item: 'video', id: 'makeClips' })
    : current === 'cut' ? { item: 'gallery', id: 'cutFilm' } : null
  return { stations, current, next }
}

/** The label of a station in words. `t` are the sentences of 1 language with their placeholders. */
export function labelText(l: StationLabel, t: Record<string, string>): string {
  const fill = (s: string, v: Record<string, number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
  switch (l.id) {
    case 'ideas': return fill(l.n === 1 ? t.idea1 : t.ideas, { n: l.n }) + (l.taken ? t.ideasTaken : '')
    case 'stages': return fill(t.stages, { n: l.n })
    case 'shots': return fill(l.n === 1 ? t.shot1 : t.shots, { n: l.n })
    case 'shoot': return fill(t.shoot, { a: l.stills, b: l.clips, n: l.n })
    case 'variants': return fill(l.n === 1 ? t.variant1 : t.variants, { n: l.n })
    default: return t[l.id]
  }
}

/** The 2 letters in the round sign: from the name when there is one, otherwise from the mail address. */
export function initialsOf(name: string, email: string): string {
  const words = (s: string) => s.split(/[^\p{L}]+/u).filter(Boolean)
  const n = words(name), m = words(email.split('@')[0])
  const from = n.length > 0 ? n : m
  return ((from.length > 1 ? from[0][0] + from[from.length - 1][0] : from[0]?.slice(0, 2)) ?? '').toUpperCase()
}
