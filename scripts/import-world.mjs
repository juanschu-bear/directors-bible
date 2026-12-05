import {readFileSync} from 'node:fs'
import {createClient} from '@supabase/supabase-js'
import sharp from 'sharp'
const ref='hlhxsuvtfyctyjdcyvaw',url=process.env.NEXT_PUBLIC_SUPABASE_URL,user=process.env.IMPORT_USER_ID
if(url!==`https://${ref}.supabase.co`||!user)throw new Error('Expected directors-bible project and IMPORT_USER_ID')
console.log(`Project directors-bible (${ref}); run import_world_${new Date().toISOString()}_${crypto.randomUUID()}`)
const db=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const check=({data,error})=>{if(error)throw error;return data}
const project=check(await db.from('projects').select('id').eq('user_id',user).eq('title','The Long Table').single()).id
const world=JSON.parse(readFileSync('data/world.json','utf8')), aliases=new Map(),characters=[]
const rows=[...world.places.map((a,i)=>({...a,key:`place-${i}`,kind:'location'})),...world.missing.map((a,i)=>({...a,key:`missing-${i}`,kind:'location'})),{...world.hero,key:'juan',kind:'character'},...world.chars.map((a,i)=>({...a,key:`character-${i}`,kind:'character'})),...world.props.map((a,i)=>({...a,key:`prop-${i}`,kind:'prop'}))]
const named={juan:['Man'],'character-0':['Woman_1'],'character-1':['Older_woman'],'character-2':['Older_man'],'character-3':['Village_grandmother'],'character-4':['younger_traveler'],'character-5':['scarf_woman'],'character-6':['young_man_in_linen'],'prop-0':['Boat'],'prop-1':['Bag'],'place-0':['Pic_1_new'],'place-2':['Sunset terrace (to create)'],'missing-0':['Reverse view (to create)'],'missing-1':['Table over the sea (to create)'],'missing-2':['Global coast (to create)']}
async function asset(row){
 check(await db.from('assets').upsert({user_id:user,project_id:null,kind:row.kind,name:row.name.en,name_i18n:row.name,description:row.desc?.en??'',description_i18n:row.desc??{},used_in_shots:row.shots??[],seed_key:`world:${row.key}`},{onConflict:'user_id,seed_key',ignoreDuplicates:true}))
 const a=check(await db.from('assets').select('*').eq('user_id',user).eq('seed_key',`world:${row.key}`).single())
 check(await db.from('project_assets').upsert({user_id:user,project_id:project,asset_id:a.id},{onConflict:'project_id,asset_id',ignoreDuplicates:true}))
 return a
}
async function view(assetId,label,image){
 check(await db.from('asset_views').upsert({user_id:user,asset_id:assetId,view:label},{onConflict:'asset_id,view',ignoreDuplicates:true}))
 let v=check(await db.from('asset_views').select('*').eq('asset_id',assetId).eq('view',label).single())
 if(image&&!v.image){
  const bytes=readFileSync(`public/img/world/${image}`),path=`${user}/world/${assetId}/${image}`,thumbnail=`${user}/world/${assetId}/${label.replaceAll(' ','-')}-thumb.webp`
  for(const [name,buffer,type] of [[path,bytes,'image/jpeg'],[thumbnail,await sharp(bytes).resize(512,512,{fit:'inside',withoutEnlargement:true}).webp().toBuffer(),'image/webp']]){
   const exists=await db.storage.from('production-media').exists(name);if(exists.error&&exists.error.statusCode!=='404')throw exists.error
   if(!exists.data)check(await db.storage.from('production-media').upload(name,buffer,{contentType:type}))
  }
  check(await db.from('asset_views').update({image:path}).eq('id',v.id).is('image',null))
  const prior=check(await db.from('tries').select('id').eq('user_id',user).eq('file_path',path));
  if(!prior.length)check(await db.from('tries').insert({user_id:user,asset_id:assetId,asset_view_id:v.id,kind:'still',file_path:path,thumbnail_path:thumbnail,source:'manual',decision:'pending',prompt_used:'Imported world preview; awaiting verification'}))
  v={...v,image:path}
 }
 return v
}
for(const row of rows){
 const a=await asset(row),label=row.kind==='character'?'front':'overview'
 const v=await view(a.id,label,row.img??row.views?.front)
 for(const alias of named[row.key]??[])aliases.set(alias,v)
 if(row.kind==='character')characters.push(v)
 if(row.key==='juan')aliases.set('Man (3-panel sheet)',await view(a.id,'3-panel sheet',null))
 if(row.key==='juan')for(const [key,image]of Object.entries(row.views))await view(a.id,({full:'full body',face:'face close-up'})[key]??key,image)
}
const shots=check(await db.from('shots').select('id,no,attach').eq('project_id',project))
const unresolved=[]
for(const shot of shots){
 let position=0
 for(const label of shot.attach.split(',').map(x=>x.trim()).filter(Boolean)){
  let views=label==='all 8 characters'?characters:[aliases.get(label)]
  if(!views[0]){
   const a=await asset({key:`reference:${label}`,kind:label==='Man (3-panel sheet)'?'character':'location',name:{de:label,en:label,es:label},shots:[shot.no]})
   const v=await view(a.id,'required reference',null);aliases.set(label,v);views=[v];unresolved.push(label)
  }
  for(const v of views)check(await db.from('shot_references').upsert({user_id:user,shot_id:shot.id,asset_view_id:v.id,position:position++,original_label:label},{onConflict:'shot_id,position',ignoreDuplicates:true}))
 }
}
console.log(JSON.stringify({worldAssets:rows.length,shots:shots.length,unresolvedPreviewLabels:[...new Set(unresolved)]}))
