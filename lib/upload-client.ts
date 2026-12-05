import type { Database } from './supabase/database.types'
import { createClient } from './supabase/client'
import { uploadRequest } from './direct-upload-validation'
export type UploadedTry = Database['public']['Tables']['tries']['Row'] & { signedUrl: string | null; thumbnailUrl: string | null }
async function upload(file: File, kind: 'still' | 'clip', target: {shotId?: string; assetViewId?: string; blockId?: string}): Promise<UploadedTry> {
 const input=uploadRequest.parse({kind,...target,contentType:file.type,size:file.size})
 const sign=await fetch('/api/uploads/sign',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})
 const intent=await sign.json(); if(!sign.ok) throw new Error(intent.error??'upload_failed')
 // Supabase's documented upload for a signed upload link. The resumable (TUS) route accepted the start but refused every following chunk in the browser, so files above 6 MB never arrived.
 const sent=await createClient().storage.from(intent.bucket).uploadToSignedUrl(intent.path,intent.token,file,{contentType:file.type,cacheControl:'3600'})
 if(sent.error){console.error('storage_upload_failed',sent.error.message);throw new Error('storage_upload_failed')}
 const complete=await fetch('/api/uploads/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uploadId:intent.uploadId})})
 const result=await complete.json();if(!complete.ok) throw new Error(result.error??'upload_failed')
 return result
}
/** Same signature as M1. Bytes go directly to Storage through a signed upload link. */
export async function uploadImage(file: File,target: {shotId?: string;assetViewId?: string}): Promise<UploadedTry> {return upload(file,'still',target)}
export async function uploadClip(file: File,target: {shotId?: string;blockId?: string}): Promise<UploadedTry> {return upload(file,'clip',target)}
