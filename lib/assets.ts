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
 // A removed figure or view counts as having no image, so its old picture is never sent to the generator again.
 return Promise.all(data.map(async r=>{const gone=!!(r.asset_views?.deleted_at||r.asset_views?.assets.deleted_at);const views=r.asset_views&&gone?{...r.asset_views,image:null}:r.asset_views;return {...r,asset_views:views,gone,signedUrl:gone?null:await signedMediaUrl(r.asset_views?.image??null)}}))
}

/** Figures, places and props that were removed from the World but are still attached to shots. */
export async function listOrphanReferences(projectId?:string){
 const {supabase}=await requireUser(),pid=await getProjectId(projectId)
 const {data,error}=await supabase.from('shot_references').select('original_label,shots!inner(no,project_id,archived_at),asset_views!inner(deleted_at,assets!inner(id,name,name_i18n,kind,deleted_at))').eq('shots.project_id',pid).is('shots.archived_at',null);if(error)throw error
 const map=new Map<string,{assetId:string;name:string;name_i18n:unknown;kind:string;shots:number[]}>()
 for(const r of data){const a=r.asset_views.assets;if(!a.deleted_at)continue;const e=map.get(a.id)??{assetId:a.id,name:a.name,name_i18n:a.name_i18n,kind:a.kind,shots:[]};if(!e.shots.includes(r.shots.no))e.shots.push(r.shots.no);map.set(a.id,e)}
 return [...map.values()].map(e=>({...e,shots:e.shots.sort((x,y)=>x-y)}))
}
