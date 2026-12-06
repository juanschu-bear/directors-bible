/** Cuts the queued items of a series, 3 at a time, then marks the series done. Every item is its own step: 1 failed clip never stops the others. */
export async function renderSeries(seriesId: string) {
  'use workflow'
  const ids = await queuedStep(seriesId)
  for (let i = 0; i < ids.length; i += 3) await Promise.all(ids.slice(i, i + 3).map((id) => renderStep(id)))
  await finishStep(seriesId)
}
async function queuedStep(seriesId: string) {
  'use step'
  const { queuedItems } = await import('../lib/series/run')
  return queuedItems(seriesId)
}
async function renderStep(itemId: string) {
  'use step'
  const { renderItem } = await import('../lib/series/run')
  return renderItem(itemId)
}
async function finishStep(seriesId: string) {
  'use step'
  const { finishSeries } = await import('../lib/series/run')
  return finishSeries(seriesId)
}
// renderItem keeps its own failures on the item; a step that still throws is not repeated on its own.
renderStep.maxRetries = 0
