'use server'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requireUser } from './auth'
import {enqueueCheck} from './supervisor'
const id=z.uuid(), i18n=z.object({de:z.string().min(1),en:z.string().min(1),es:z.string().min(1)}).strict()
const patchSchema=z.object({name:z.string().min(1).max(200).optional(),description:z.string().max(20000).optional(),prompt:z.string().max(20000).optional(),name_i18n:i18n.optional(),description_i18n:i18n.optional(),used_in_shots:z.array(z.number().int().positive()).optional()}).strict()
function refresh(){revalidatePath('/[lang]','layout')}
export async function updateAsset(assetId:string,patch:z.infer<typeof patchSchema>){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('assets').update(patchSchema.parse(patch)).eq('id',id.parse(assetId)).is('deleted_at',null).select().single();if(error)throw error;refresh();return data
}
/** Archive rather than destroying tries and shot-reference history. */
export async function deleteAsset(assetId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('assets').update({deleted_at:new Date().toISOString()}).eq('id',id.parse(assetId)).select('id').single();if(error)throw error;refresh();return data
}
/** Empty one view slot. The view stays, earlier attempts stay in the history. */
export async function clearViewImage(viewId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('asset_views').update({image:null}).eq('id',id.parse(viewId)).select('id').single();if(error)throw error;refresh();return data
}
export async function deleteView(viewId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('asset_views').update({image:null,deleted_at:new Date().toISOString()}).eq('id',id.parse(viewId)).select('id').single();if(error)throw error;refresh();return data
}
export async function setViewImage(viewId:string,tryId:string){
 const {supabase,userId}=await requireUser();const {data,error}=await supabase.rpc('set_view_from_try',{p_view:id.parse(viewId),p_try:id.parse(tryId)});if(error)throw error
 const {data:source,error:se}=await supabase.from('tries').select('*').eq('id',tryId).single();if(se)throw se
 const {data:attempt,error:ie}=await supabase.from('tries').insert({user_id:userId,asset_id:data.asset_id,asset_view_id:data.id,kind:'still',source:'manual',file_path:source.file_path,thumbnail_path:source.thumbnail_path,prompt_used:data.prompt,decision:'pending'}).select().single();if(ie)throw ie
 await enqueueCheck(attempt.id,userId).catch(()=>console.error('supervisor_dispatch_failed'));refresh();return data
}
export async function linkAsset(projectId:string,assetId:string){
 const {supabase,userId}=await requireUser();const {data,error}=await supabase.from('project_assets').upsert({project_id:id.parse(projectId),asset_id:id.parse(assetId),user_id:userId},{onConflict:'project_id,asset_id'}).select().single();if(error)throw error;refresh();return data
}
export async function unlinkAsset(projectId:string,assetId:string){
 const {supabase}=await requireUser();const {error}=await supabase.from('project_assets').delete().eq('project_id',id.parse(projectId)).eq('asset_id',id.parse(assetId));if(error)throw error;refresh()
}
export async function createLibraryAsset(input:{kind:'location'|'character'|'prop';name:string;name_i18n?:z.infer<typeof i18n>;description?:string;prompt?:string}){
 const parsed=z.object({kind:z.enum(['location','character','prop']),name:z.string().min(1).max(200),name_i18n:i18n.optional(),description:z.string().max(20000).optional(),prompt:z.string().max(20000).optional()}).strict().parse(input)
 const {supabase,userId}=await requireUser();const {data,error}=await supabase.from('assets').insert({...parsed,user_id:userId,project_id:null}).select().single();if(error)throw error;refresh();return data
}
export async function setShotReference(input:{shotId:string;viewId:string;position:number;originalLabel:string}){
 const p=z.object({shotId:id,viewId:id,position:z.number().int().nonnegative(),originalLabel:z.string().min(1).max(500)}).strict().parse(input)
 const {supabase,userId}=await requireUser();const {data,error}=await supabase.from('shot_references').upsert({user_id:userId,shot_id:p.shotId,asset_view_id:p.viewId,position:p.position,original_label:p.originalLabel},{onConflict:'shot_id,position'}).select().single();if(error)throw error;refresh();return data
}

/** Point every shot that still uses a removed World entry at a live one. Views are matched by name, the front view is the fallback. */
export async function replaceInShots(fromAssetId:string,toAssetId:string){
 const {supabase}=await requireUser()
 const {data:from,error:fe}=await supabase.from('asset_views').select('id,view').eq('asset_id',id.parse(fromAssetId));if(fe)throw fe
 const {data:to,error:te}=await supabase.from('asset_views').select('id,view,image,assets!inner(deleted_at)').eq('asset_id',id.parse(toAssetId)).is('deleted_at',null);if(te)throw te
 const live=to.filter(v=>!v.assets.deleted_at);if(!live.length)throw new Error('target_has_no_views')
 const fallback=live.find(v=>v.view==='front'&&v.image)??live.find(v=>v.image)??live[0]
 let moved=0
 for(const f of from){
  const same=live.find(v=>v.view===f.view),target=same?.image?same:fallback
  const {data,error}=await supabase.from('shot_references').update({asset_view_id:target.id}).eq('asset_view_id',f.id).select('id');if(error)throw error
  moved+=data.length
 }
 refresh();return {moved}
}
