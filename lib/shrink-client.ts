'use client'
import { AUDIO_BITRATE, type ShrinkPlan } from './shrink'

type Opfs = { dir: FileSystemDirectoryHandle; name: string }

/**
 * Somewhere to write the new file: on disk (the browser's private folder) when it has room, else in memory.
 * Private windows give that folder very little room, so the space is checked first.
 */
async function diskTarget(need: number): Promise<Opfs | null> {
  try {
    const dir = await navigator.storage?.getDirectory?.()
    if (!dir || !('createWritable' in FileSystemFileHandle.prototype)) return null
    const { quota = 0, usage = 0 } = await navigator.storage.estimate()
    if (quota - usage < need * 1.3) return null
    return { dir, name: `shrink-${crypto.randomUUID()}.mp4` }
  } catch { return null }
}
const full = (e: unknown) => e instanceof DOMException && e.name === 'QuotaExceededError'

/**
 * Re-encodes a large clip into an MP4 that the cut can work with. Runs on the computer's own video chip through
 * the browser. Returns the new file and a cleanup for its temporary copy.
 */
export async function shrinkClip(file: File, plan: ShrinkPlan, onProgress: (p: number) => void, signal: AbortSignal): Promise<{ file: File; done: () => void }> {
  const disk = await diskTarget(plan.bytes)
  try { return await run(file, plan, onProgress, signal, disk) } catch (e) {
    // The disk filled up halfway: once more in memory.
    if (disk && full(e) && !signal.aborted) return run(file, plan, onProgress, signal, null)
    throw e
  }
}

async function run(file: File, plan: ShrinkPlan, onProgress: (p: number) => void, signal: AbortSignal, disk: Opfs | null): Promise<{ file: File; done: () => void }> {
  const mb = await import('mediabunny')
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS })
  let writable: FileSystemWritableFileStream | null = null
  let target: InstanceType<typeof mb.StreamTarget> | InstanceType<typeof mb.BufferTarget>
  if (disk) {
    writable = await (await disk.dir.getFileHandle(disk.name, { create: true })).createWritable()
    target = new mb.StreamTarget(writable, { chunked: true })
  } else target = new mb.BufferTarget()
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: disk ? 'reserve' : 'in-memory' }), target })
  const audioCodec = (await mb.canEncodeAudio('aac', { quality: new mb.Quality({ bitrate: AUDIO_BITRATE }) })) ? 'aac' : 'opus'
  const conversion = await mb.Conversion.init({
    input, output, tracks: 'primary', showWarnings: false,
    video: { width: plan.width, height: plan.height, fit: 'contain', codec: 'avc', quality: new mb.Quality({ bitrate: plan.bitrate, bitrateMode: 'variable' }), keyFrameInterval: 2, forceTranscode: true, allowTransformationMetadata: false },
    audio: { codec: audioCodec, quality: new mb.Quality({ bitrate: AUDIO_BITRATE }), forceTranscode: true },
  })
  const drop = async () => { if (disk) await disk.dir.removeEntry(disk.name).catch(() => undefined) }
  // A clip without a readable picture can't become a cut.
  if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.isVideoTrack())) {
    await writable?.abort().catch(() => undefined); await drop()
    throw new Error(conversion.discardedTracks.some((d) => d.reason === 'no_encodable_target_codec') ? 'shrink_unsupported' : 'shrink_unreadable')
  }
  conversion.onProgress = (p) => onProgress(Math.min(1, Math.max(0, p)))
  const stop = () => { void conversion.cancel() }
  signal.addEventListener('abort', stop, { once: true })
  try { await conversion.execute() } catch (e) {
    await drop()
    throw signal.aborted ? new Error('aborted') : e
  } finally { signal.removeEventListener('abort', stop) }
  const name = file.name.replace(/\.[^.]+$/, '') + '.mp4'
  if (disk) {
    const saved = await (await disk.dir.getFileHandle(disk.name)).getFile()
    return { file: new File([saved], name, { type: 'video/mp4' }), done: () => { void drop() } }
  }
  const buffer = (target as InstanceType<typeof mb.BufferTarget>).buffer
  if (!buffer) throw new Error('shrink_failed')
  return { file: new File([buffer], name, { type: 'video/mp4' }), done: () => undefined }
}
