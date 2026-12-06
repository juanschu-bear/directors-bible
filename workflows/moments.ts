/** Reads 1 clip in 3 steps: measure it, write down what is said, mark the moments. Each step leaves its result in the reading row, so a long clip never has to fit into 1 function run. */
export async function readClipMoments(readingId: string) {
  'use workflow'
  if (!(await measureStep(readingId))) return
  if (!(await transcribeStep(readingId))) return
  await analyseStep(readingId)
}
async function measureStep(readingId: string) {
  'use step'
  const { measureClip } = await import('../lib/moments/run')
  return measureClip(readingId)
}
async function transcribeStep(readingId: string) {
  'use step'
  const { transcribeClip } = await import('../lib/moments/run')
  return transcribeClip(readingId)
}
async function analyseStep(readingId: string) {
  'use step'
  const { analyseClip } = await import('../lib/moments/run')
  return analyseClip(readingId)
}
// A transcript and an analysis cost money; a failed step is reported, never silently repeated.
measureStep.maxRetries = 0
transcribeStep.maxRetries = 0
analyseStep.maxRetries = 0
