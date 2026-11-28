import type { Database } from './supabase/database.types'
import { Upload } from 'tus-js-client'
import { createClient } from './supabase/client'
import { uploadRequest } from './direct-upload-validation'
export type UploadedTry = Database['public']['Tables']['tries']['Row'] & { signedUrl: string | null; thumbnailUrl: string | null }
async function upload(file: File, kind: 'still' | 'clip', target: {shotId?: string; assetViewId?: string; blockId?: string}): Promise<UploadedTry> {
 const input=uploadRequest.parse({kind,...target,contentType:file.type,size:file.size})
 const sign=await fetch('/api/uploads/sign',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})
 const intent=await sign.json(); if(!sign.ok) throw new Error(intent.error??'upload_failed')
 const {data:{session}}=await createClient().auth.getSession()
 if(!session) throw new Error('unauthorized')
 await new Promise<void>((resolve,reject)=>{
  const task=new Upload(file,{
   endpoint:intent.resumableEndpoint,headers:{'x-signature':intent.token,Authorization:`Bearer ${session.access_token}`} ,chunkSize:6*1024*1024,
   retryDelays:[0,1000,3000,5000],uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,
   // Intent-specific identity prevents resuming a different target/file with the same name.
   fingerprint:async()=>intent.uploadId,
   metadata:{bucketName:intent.bucket,objectName:intent.path,contentType:file.type,cacheControl:'3600'},
   onError:()=>reject(new Error('storage_upload_failed')),onSuccess:()=>resolve(),
  });task.start()
 })
 const complete=await fetch('/api/uploads/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uploadId:intent.uploadId})})
 const result=await complete.json();if(!complete.ok) throw new Error(result.error??'upload_failed')
 return result
}
/** Same signature as M1. Bytes go directly to Storage with resumable signed uploads. */
export async function uploadImage(file: File,target: {shotId?: string;assetViewId?: string}): Promise<UploadedTry> {return upload(file,'still',target)}
export async function uploadClip(file: File,target: {shotId?: string;blockId?: string}): Promise<UploadedTry> {return upload(file,'clip',target)}
