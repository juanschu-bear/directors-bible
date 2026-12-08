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
/**
 * Cuts the versions of 1 video again after its pictures changed. When a picture is being generated, it first waits for that clip
 * (at most half an hour) and puts it into the plan; a generation that fails leaves the picture as its graphic. Then 6 at a time, as above.
 */
export async function rerenderOrder(orderId: string, indexes: number[], job: { id: string; pic: number; key: string } | null) {
  'use workflow'
  if (job) {
    let state: 'done' | 'failed' | 'wait' = 'wait'
    for (let i = 0; i < 120 && state === 'wait'; i++) {
      state = await jobStep(job.id)
      if (state === 'wait') await sleep('15s')
    }
    await attachStep(orderId, job.key, job.pic, job.id, state === 'done')
  }
  for (let start = 0; start < indexes.length; start += AT_ONCE) {
    await Promise.allSettled(indexes.slice(start, start + AT_ONCE).map((i) => againStep(orderId, i)))
  }
}
/**
 * Makes 1 new camera angle of a sentence: cut out of its clip, filmed again by the angle service, taken into our storage and laid over
 * the sentence. Usually a few minutes; after 40 it gives up and stops the request. A failure leaves the sentence as it was. When it was
 * the last angle of the video still being made, the versions are cut again, 6 at a time.
 */
export async function makeAngle(jobId: string) {
  'use workflow'
  try {
    await angleCutStep(jobId)
    await angleLookStep(jobId)
    await angleSubmitStep(jobId)
    let state: 'wait' | 'done' | 'failed' = 'wait'
    for (let i = 0; i < 160 && state === 'wait'; i++) {
      await sleep('15s')
      state = await anglePollStep(jobId)
    }
    if (state === 'done') await angleTakeStep(jobId)
    else await angleFailStep(jobId, state === 'wait' ? 'timed_out' : 'failed')
  } catch (e) {
    await angleFailStep(jobId, e instanceof Error && /^[a-z_]{3,60}$/.test(e.message) ? e.message : 'failed')
  }
  const { orderId, indexes } = await angleAttachStep(jobId)
  for (let start = 0; start < indexes.length; start += AT_ONCE) {
    await Promise.allSettled(indexes.slice(start, start + AT_ONCE).map((i) => againStep(orderId, i)))
  }
}
async function angleCutStep(jobId: string) {
  'use step'
  const { cutAngleInput } = await import('../lib/orders/angles')
  return cutAngleInput(jobId)
}
angleCutStep.maxRetries = 1
async function angleLookStep(jobId: string) {
  'use step'
  const { lookAngleJob } = await import('../lib/orders/angles')
  return lookAngleJob(jobId)
}
angleLookStep.maxRetries = 1
async function angleSubmitStep(jobId: string) {
  'use step'
  const { submitAngleJob } = await import('../lib/orders/angles')
  return submitAngleJob(jobId)
}
async function anglePollStep(jobId: string) {
  'use step'
  const { pollAngleJob } = await import('../lib/orders/angles')
  return pollAngleJob(jobId)
}
async function angleTakeStep(jobId: string) {
  'use step'
  const { takeAngleJob } = await import('../lib/orders/angles')
  return takeAngleJob(jobId)
}
angleTakeStep.maxRetries = 1
async function angleFailStep(jobId: string, error: string) {
  'use step'
  const { failAngleJob } = await import('../lib/orders/angles')
  return failAngleJob(jobId, error)
}
async function angleAttachStep(jobId: string) {
  'use step'
  const { attachAngleJob } = await import('../lib/orders/angles')
  return attachAngleJob(jobId)
}

async function jobStep(jobId: string) {
  'use step'
  const { jobState } = await import('../lib/orders/bildplan')
  return jobState(jobId)
}
async function attachStep(orderId: string, key: string, pic: number, jobId: string, done: boolean) {
  'use step'
  const { attachJob } = await import('../lib/orders/bildplan')
  return attachJob(orderId, key, pic, jobId, done)
}
async function againStep(orderId: string, index: number) {
  'use step'
  const { renderOutput } = await import('../lib/orders/run')
  return renderOutput(orderId, index, null, true)
}
againStep.maxRetries = 0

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
