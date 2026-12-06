/**
 * Remaining time from live progress: how far a job got over the last moments, not since its start,
 * so a connection that gets faster or slower shows up within seconds.
 */
export type Sample = { t: number; p: number }
const WINDOW_MS = 25_000

/** Adds a reading and drops the ones older than the window, keeping 1 from before it as the starting point. */
export function addSample(samples: Sample[], t: number, p: number): Sample[] {
  const next = [...samples, { t, p }]
  while (next.length > 2 && next[1].t < t - WINDOW_MS) next.shift()
  return next
}

/** Seconds left, or null while there is too little to go on (the first seconds, the first percent). */
export function etaSeconds(samples: Sample[], phaseStart: number): number | null {
  if (samples.length < 2) return null
  const first = samples[0], last = samples[samples.length - 1]
  if (last.t - phaseStart < 4000 || last.p < 0.02 || last.p >= 1) return null
  const rate = (last.p - first.p) / Math.max(1, last.t - first.t)
  if (rate <= 0) return null
  return Math.round((1 - last.p) / rate / 1000)
}

/** The upload speed remembered for next time: the newest measurement counts half. */
export function blendSpeed(old: number | null, measured: number) {
  return old && old > 0 ? Math.round(old * 0.5 + measured * 0.5) : Math.round(measured)
}

/** Rounds a duration the way people say it: 10-second steps under a minute, whole minutes after. */
export function spoken(seconds: number): { h: number; m: number; s: number } {
  if (seconds < 55) return { h: 0, m: 0, s: Math.max(10, Math.round(seconds / 10) * 10) }
  const m = Math.max(1, Math.round(seconds / 60))
  return { h: Math.floor(m / 60), m: m % 60, s: 0 }
}
