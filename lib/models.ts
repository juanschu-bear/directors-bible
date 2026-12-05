// Limits from Buzzy's model list, checked 2026-11-28 (spec part C).
export const imageModels = [
  { id: 'seedream-5.5', name: 'Seedream 5.5', maxRefs: 14, maxRes: '2k', maxPrompt: 5000 },
  { id: 'nano-banana-2.1', name: 'Nano Banana 2.1', maxRefs: 14, maxRes: '4k', maxPrompt: 32768 },
  { id: 'gpt-image-2', name: 'gpt-image-2', maxRefs: 16, maxRes: '4k', maxPrompt: 32000 },
  { id: 'mj-v8.2', name: 'mj_v8.2', maxRefs: 5, maxRes: '1k', maxPrompt: 4000 },
] as const

export const videoModels = [
  { id: 'seedance-2.5', name: 'Seedance 2.5', min: 4, range: '4–30 s', maxRes: '1080p' },
  { id: 'magi-2', name: 'magi-2', min: 4, range: '4–30 s', maxRes: '1080p' },
  { id: 'kling-4.0', name: 'Kling 4.0', min: 3, range: '3–30 s', maxRes: '1080p' },
  { id: 'wan3.0-video', name: 'wan3.0-video', min: 2, range: '2–30 s', maxRes: '1080p' },
  { id: 'veo-3.1', name: 'Veo 3.1', min: 4, range: '4 / 6 / 8 s', maxRes: '4k' },
] as const

// Server read API for the live catalog. Constants above are deprecated compatibility
// exports until Claude replaces synchronous selectors in the reserved frontend files.
export { listModels } from './production'
