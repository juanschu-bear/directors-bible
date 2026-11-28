import data from '@/data/shots.json'

export type StillStatus = 'frei' | 'pruefung' | 'korrigieren' | 'prompt' | 'offen'
export type ClipStatus = 'frei' | 'pruefung' | 'prompt' | 'offen'

export type Shot = {
  no: number
  act: number
  actName: string
  actSub: string
  desc: string
  action: string
  size: string
  angle: string
  move: string
  dur: number
  purpose: string
  prompt: string
  attach: string
  vo: string | null
  stillStatus: StillStatus
  clipStatus: ClipStatus
}

// Seed data from the approved shot plan. Replaced by the database in M1 backend.
export const shots = data as Shot[]

export const totalDuration = shots.reduce((sum, s) => sum + s.dur, 0)

export function formatSeconds(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value) + ' s'
}
