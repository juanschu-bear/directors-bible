import {enqueueCheck} from './supervisor'
import 'server-only'
import sharp from 'sharp'
import { z } from 'zod'
import { requireUser } from './auth'
import { adminClient } from './supabase/admin'
import { MEDIA_BUCKET, signedMediaUrl } from './media'
import { mediaTypes, uploadRequest, validClipHeader } from './direct-upload-validation'
import { imageExtension } from './upload-validation'
export async function beginUpload(input: z.infer<typeof uploadRequest>) {
 const parsed=uploadRequest.parse(input)
 const {supabase,userId}=await requireUser()
 const target=parsed.shotId ? supabase.from('shots').select('id').eq('id',parsed.shotId).single() : parsed.assetViewId ? supabase.from('asset_views').select('id').eq('id',parsed.assetViewId).single() : supabase.from('video_blocks').select('id').eq('id',parsed.blockId!).single()
 const {error:targetError}=await target; if(targetError) throw targetError
 const db=adminClient()
 const id=crypto.randomUUID(), path=`${userId}/${id}.${mediaTypes[parsed.contentType]}`
 const {error}=await db.from('upload_intents').insert({id,user_id:userId,shot_id:parsed.shotId,asset_view_id:parsed.assetViewId,block_id:parsed.blockId,kind:parsed.kind,path,content_type:parsed.contentType,byte_size:parsed.size})
 if(error) throw error
 const signed=await db.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path,{upsert:false})
 if(signed.error) throw signed.error
 return {uploadId:id,path,token:signed.data.token,signedUploadUrl:signed.data.signedUrl,bucket:MEDIA_BUCKET,
  resumableEndpoint:`${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace('.supabase.co', '.storage.supabase.co')}/storage/v1/upload/resumable`}
}
export async function completeUpload(uploadId: string) {
 const {userId}=await requireUser(), db=adminClient()
 const {data:i,error}=await db.from('upload_intents').select('*').eq('id',z.uuid().parse(uploadId)).eq('user_id',userId).single()
 if(error) throw error
 if(new Date(i.expires_at).getTime()<Date.now() && !i.try_id) throw new Error('upload_expired')
 let thumbnail: string | undefined
 if(!i.try_id) {
  const info=await db.storage.from(MEDIA_BUCKET).info(i.path)
  if(info.error) throw info.error
  if(info.data.size!==i.byte_size || info.data.contentType!==i.content_type) throw new Error('upload_metadata_mismatch')
  const signed=await db.storage.from(MEDIA_BUCKET).createSignedUrl(i.path,120)
  if(signed.error) throw signed.error
  const response=await fetch(signed.data.signedUrl,{headers:i.kind==='clip'?{Range:'bytes=0-63'}:undefined,cache:'no-store'})
  if(!response.ok) throw new Error('media_read_failed')
  // Refuse an origin which ignores Range instead of loading a 500 MB clip into the function.
  if(i.kind==='clip' && response.status!==206) {await response.body?.cancel();throw new Error('range_not_supported')}
  const bytes=new Uint8Array(await response.arrayBuffer())
  if(i.kind==='still') {
   imageExtension(bytes,i.content_type)
   const small=await sharp(bytes,{limitInputPixels:100_000_000}).rotate().resize(512,512,{fit:'inside',withoutEnlargement:true}).webp({quality:75}).toBuffer()
   thumbnail=`${userId}/${i.id}-thumb.webp`
   const saved=await db.storage.from(MEDIA_BUCKET).upload(thumbnail,small,{contentType:'image/webp',upsert:true})
   if(saved.error) throw saved.error
  } else if(!validClipHeader(bytes,i.content_type)) throw new Error('invalid_clip')
 }
 const recorded=await db.rpc('complete_upload',{p_id:i.id,p_user:userId,p_thumbnail:thumbnail})
 if(recorded.error) throw recorded.error
 const attempt=recorded.data
 if(!i.try_id) await enqueueCheck(attempt.id,userId).catch(()=>console.error("supervisor_dispatch_failed"))
 return {...attempt,signedUrl:await signedMediaUrl(attempt.file_path),thumbnailUrl:await signedMediaUrl(attempt.thumbnail_path)}
}
