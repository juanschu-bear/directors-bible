import 'server-only'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { signedMediaUrl } from './media'
import { z } from 'zod'
async function readAssets(projectId?:string,kind?:'location'|'character'|'prop'){
 const {supabase}=await requireUser()
 let query=supabase.from('assets').select('*, asset_views(*)').is('deleted_at',null).order('name')
 if(projectId){
  const {data,error}=await supabase.from('project_assets').select('asset_id').eq('project_id',projectId);if(error)throw error
  if(!data.length)return [];query=query.in('id',data.map(x=>x.asset_id))
 }
 if(kind) query=query.eq('kind',z.enum(['location','character','prop']).parse(kind))
 const {data,error}=await query;if(error)throw error
 return Promise.all(data.map(async({asset_views,...asset})=>({...asset,views:await Promise.all(asset_views.filter(v=>!v.deleted_at).map(async v=>({...v,signedUrl:await signedMediaUrl(v.image)})))})))
}
export async function listAssets(projectId?:string){return readAssets(await getProjectId(projectId))}
export async function listLibraryAssets(kind?:'location'|'character'|'prop'){return readAssets(undefined,kind)}
export async function listShotReferences(shotId:string){
 const {supabase}=await requireUser();const {data,error}=await supabase.from('shot_references').select('*, asset_views(*, assets(*))').eq('shot_id',z.uuid().parse(shotId)).order('position');if(error)throw error
 return Promise.all(data.map(async r=>({...r,signedUrl:r.asset_views?.deleted_at||r.asset_views?.assets.deleted_at?null:await signedMediaUrl(r.asset_views?.image??null)})))
}
