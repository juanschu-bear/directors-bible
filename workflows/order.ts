import { sleep } from 'workflow'

/** Versions of 1 order rendered at the same time; each render runs on its own isolated computer. */
const AT_ONCE = 6

/**
 * The director in the cloud works off 1 order: it waits until the clips are read, plans, renders the versions 6 at a time, each on its own step, and closes the order.
 * It runs without a browser and survives deploys; the order window and the Director's Cut only watch it.
 */
export async function runOrder(orderId: string) {
  'use workflow'
  let state: 'ready' | 'wait' | 'failed' = 'wait'
  // Reading a clip takes a minute or 2; after 20 minutes the order gives up instead of waiting forever.
  for (let i = 0; i < 80 && state === 'wait'; i++) {
    state = await readyStep(orderId)
    if (state === 'wait') await sleep('15s')
  }
  if (state !== 'ready') { await failStep(orderId, state === 'wait' ? 'reading_timed_out' : ''); return }
  const versions = await planStep(orderId)
  // 6 versions render at once, each in its own step; the first of each round leads on the cutting table. A failed version keeps its
  // failure on the order and never stops the others.
  for (let start = 0; start < versions; start += AT_ONCE) {
    const round = Array.from({ length: Math.min(AT_ONCE, versions - start) }, (_, k) => start + k)
    await Promise.allSettled(round.map((i) => renderStep(orderId, i, i === start ? start - AT_ONCE : null)))
  }
  for (let i = 0; i < 240 && !(await seriesStep(orderId)); i++) await sleep('15s')
  await finishStep(orderId)
}
async function readyStep(orderId: string) {
  'use step'
  const { readiness } = await import('../lib/orders/run')
  return readiness(orderId)
}
async function failStep(orderId: string, error: string) {
  'use step'
  if (!error) return
  const { failOrder } = await import('../lib/orders/run')
  return failOrder(orderId, error)
}
async function planStep(orderId: string) {
  'use step'
  const { planOrder } = await import('../lib/orders/run')
  return planOrder(orderId)
}
async function renderStep(orderId: string, index: number, after: number | null) {
  'use step'
  const { renderOutput } = await import('../lib/orders/run')
  return renderOutput(orderId, index, after)
}
async function seriesStep(orderId: string) {
  'use step'
  const { seriesDone } = await import('../lib/orders/run')
  return seriesDone(orderId)
}
async function finishStep(orderId: string) {
  'use step'
  const { finishOrder } = await import('../lib/orders/run')
  return finishOrder(orderId)
}
// Planning and rendering keep their own failures on the order; a step that still throws is not repeated on its own (a render costs minutes).
planStep.maxRetries = 0
renderStep.maxRetries = 0
