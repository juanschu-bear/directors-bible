'use server'
import {z} from 'zod'
import {requireUser} from './auth'
import {enqueueCheck} from './supervisor'
export async function bindImageToShot(shotId:string,sourceTryId:string){
 const {supabase,userId}=await requireUser(),{data:shot,error}=await supabase.from('shots').select('id,prompt').eq('id',z.uuid().parse(shotId)).is('archived_at',null).single();if(error)throw error
 const {data:source,error:se}=await supabase.from('tries').select('*').eq('id',z.uuid().parse(sourceTryId)).eq('kind','still').single();if(se)throw se
 const {data,error:ie}=await supabase.from('tries').insert({user_id:userId,shot_id:shot.id,kind:'still',file_path:source.file_path,thumbnail_path:source.thumbnail_path,prompt_used:shot.prompt,source:'manual',decision:'pending'}).select().single();if(ie)throw ie
 await supabase.from('shots').update({stillStatus:'pruefung',needs_recheck:true}).eq('id',shot.id)
 await enqueueCheck(data.id,userId).catch(()=>console.error('supervisor_dispatch_failed'));return data
}
