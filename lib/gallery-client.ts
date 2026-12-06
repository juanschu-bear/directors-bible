import { createClient } from './supabase/client'
import { supabaseConfig } from './supabase/config'
import { CLIP_LIMIT } from './direct-upload-validation'
import { SOURCE_LIMIT } from './shrink'
import { MUSIC_LIMIT, musicType } from './variants-validation'

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await r.json()
  if (!r.ok) throw new Error(json.error ?? 'upload_failed')
  return json
}
type Link = { path: string; token: string; signedUrl?: string }
async function send(bucket: string, link: Link, body: Blob, contentType: string) {
  const sent = await createClient().storage.from(bucket).uploadToSignedUrl(link.path, link.token, body, { contentType, cacheControl: '3600' })
  if (sent.error) {
    console.error('storage_upload_failed', sent.error.message)
    throw new Error(/maximum allowed size|too large|payload/i.test(sent.error.message) ? 'storage_too_large' : 'storage_upload_failed')
  }
}
const tooLarge = (m: string) => /maximum allowed size|too large|payload|413/i.test(m)
function storageBase() {
  const { url } = supabaseConfig()
  const host = new URL(url)
  return host.hostname.endsWith('.supabase.co') ? `https://${host.hostname.replace('.supabase.co', '.storage.supabase.co')}` : url
}
/**
 * Some browsers, extensions or networks block PATCH requests, which every piece after the first needs.
 * 1 tiny request finds out once; the storage answers it with an error, a blocked browser not at all.
 */
let piecesWork: Promise<boolean> | null = null
function canSendPieces() {
  piecesWork ??= fetch(`${storageBase()}/storage/v1/upload/resumable/sign/probe`, { method: 'PATCH', headers: { 'Tus-Resumable': '1.0.0' } }).then(() => true, () => false)
  return piecesWork
}
/** The whole file in 1 request, with progress. For browsers that can't send pieces. */
function sendWhole(link: Link, body: File, contentType: string, onProgress?: (p: number) => void, signal?: AbortSignal) {
  const { key } = supabaseConfig()
  return new Promise<void>((resolve, reject) => {
    if (!link.signedUrl) return reject(new Error('storage_upload_failed'))
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', link.signedUrl)
    xhr.setRequestHeader('apikey', key)
    xhr.setRequestHeader('content-type', contentType)
    xhr.setRequestHeader('cache-control', 'max-age=3600')
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total) }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      console.error('storage_upload_failed', xhr.status, xhr.responseText.slice(0, 200))
      reject(new Error(xhr.status === 413 || tooLarge(xhr.responseText) ? 'storage_too_large' : 'storage_upload_failed'))
    }
    xhr.onerror = () => reject(new Error('storage_upload_failed'))
    signal?.addEventListener('abort', () => { xhr.abort(); reject(new Error('aborted')) }, { once: true })
    xhr.send(body)
  })
}
/**
 * Big files go up in 6 MB pieces (the storage's resumable upload). A dropped connection retries the piece
 * instead of starting over, and every piece reports progress.
 */
async function sendInPieces(bucket: string, link: Link, body: File, contentType: string, onProgress?: (p: number) => void, signal?: AbortSignal, renew?: () => Promise<string>) {
  const { Upload } = await import('tus-js-client')
  // A signed upload goes to the resumable route's /sign address; the token in x-signature is its only key.
  const endpoint = `${storageBase()}/storage/v1/upload/resumable/sign`
  // The signed key lasts 2 hours. A long upload asks for a fresh one before it runs out, and once more if it was refused.
  let token = link.token, signedAt = Date.now()
  const fresh = async () => { if (renew && Date.now() - signedAt > 100 * 60 * 1000) { token = await renew(); signedAt = Date.now() } }
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(body, {
      endpoint,
      onBeforeRequest: async (req) => { await fresh(); req.setHeader('x-signature', token) },
      onShouldRetry: (err, attempt) => {
        const status = err.originalResponse?.getStatus() ?? 0
        if (status === 401 || status === 403) { signedAt = 0; return !!renew && attempt < 2 }
        return status === 0 || status >= 500 || status === 409 || status === 423
      },
      metadata: { bucketName: bucket, objectName: link.path, contentType, cacheControl: '3600' },
      chunkSize: 6 * 1024 * 1024,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      retryDelays: [0, 2000, 5000, 10000, 20000, 30000],
      onProgress: (sent, total) => onProgress?.(total ? sent / total : 0),
      onSuccess: () => resolve(),
      onError: (e) => { console.error('storage_upload_failed', e.message); reject(new Error(tooLarge(e.message) ? 'storage_too_large' : 'storage_upload_failed')) },
    })
    signal?.addEventListener('abort', () => { void upload.abort(true); reject(new Error('aborted')) }, { once: true })
    upload.start()
  })
}

/** Reads length and size from the film itself and takes 1 frame as its preview image. */
function inspect(file: File): Promise<{ duration: number; width: number; height: number; thumb: Blob | null }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    const end = () => URL.revokeObjectURL(url)
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    video.onerror = () => { end(); reject(new Error('unreadable_video')) }
    video.onloadedmetadata = () => { video.currentTime = Math.min(1, video.duration / 2) }
    video.onseeked = () => {
      const { duration, videoWidth: width, videoHeight: height } = video
      const scale = Math.min(1, 720 / Math.max(width, height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((thumb) => { end(); resolve({ duration, width, height, thumb }) }, 'image/jpeg', 0.82)
    }
    video.src = url
  })
}

export async function uploadVariant(file: File, projectId: string) {
  if (file.size > CLIP_LIMIT) throw new Error('file_too_large')
  const contentType = file.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4'
  const { duration, width, height, thumb } = await inspect(file)
  if (!duration || !width || !height) throw new Error('unreadable_video')
  const title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) || 'Video'
  const intent = await post<{ id: string; bucket: string; video: Link; thumb: Link | null }>('/api/variants/sign', {
    projectId, title, duration: Math.round(duration * 100) / 100, width, height, contentType, size: file.size, ...(thumb ? { thumbType: 'image/jpeg' } : {}),
  })
  await send(intent.bucket, intent.video, file, contentType)
  if (thumb && intent.thumb) await send(intent.bucket, intent.thumb, thumb, 'image/jpeg').catch(() => undefined)
  await post('/api/variants/complete', { id: intent.id })
}

/** A clip brought in from outside: it keeps its file name, so numbered files stay in order. */
export async function uploadClip(file: File, projectId: string, folder = '', onProgress?: (p: number) => void, signal?: AbortSignal) {
  if (file.size > SOURCE_LIMIT) throw new Error('file_too_large')
  const contentType = file.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4'
  const { duration, width, height, thumb } = await inspect(file)
  if (!duration || !width || !height) throw new Error('unreadable_video')
  const name = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 120) || 'Clip'
  const intent = await post<{ id: string; bucket: string; video: Link; thumb: Link | null }>('/api/clips/sign', {
    projectId, name, folder: folder.trim().slice(0, 80), duration: Math.round(duration * 100) / 100, width, height, contentType, size: file.size, ...(thumb ? { thumbType: 'image/jpeg' } : {}),
  })
  let finished = false
  try {
    if (file.size <= 6 * 1024 * 1024) { await send(intent.bucket, intent.video, file, contentType); onProgress?.(1) }
    else if (await canSendPieces()) await sendInPieces(intent.bucket, intent.video, file, contentType, onProgress, signal, async () => (await post<{ video: Link }>('/api/clips/renew', { id: intent.id })).video.token)
    else await sendWhole(intent.video, file, contentType, onProgress, signal)
    if (thumb && intent.thumb) await send(intent.bucket, intent.thumb, thumb, 'image/jpeg').catch(() => undefined)
    await post('/api/clips/complete', { id: intent.id })
    finished = true
    return intent.id
  } finally {
    // A stopped or failed upload leaves nothing behind: its row and what arrived of the file go.
    if (!finished) void post('/api/clips/discard', { id: intent.id }).catch(() => undefined)
  }
}

function audioLength(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const audio = new Audio()
    const end = (v?: number) => { URL.revokeObjectURL(url); resolve(v && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : undefined) }
    audio.onloadedmetadata = () => end(audio.duration)
    audio.onerror = () => end()
    audio.src = url
  })
}

export async function uploadMusic(file: File, projectId: string) {
  if (file.size > MUSIC_LIMIT) throw new Error('file_too_large')
  const contentType = musicType(file.name, file.type)
  if (!contentType) throw new Error('invalid_media_type')
  const duration = await audioLength(file)
  const name = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 120) || 'Track'
  const intent = await post<{ id: string; bucket: string } & Link>('/api/music/sign', { projectId, name, contentType, size: file.size, ...(duration ? { duration } : {}) })
  await send(intent.bucket, intent, file, contentType)
  await post('/api/music/complete', { id: intent.id })
}
