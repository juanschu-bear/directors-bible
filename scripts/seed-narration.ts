import {createClient} from '@supabase/supabase-js'
async function main(){
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!),projectId='8e283098-da84-4a98-b51b-99c0b54ce570'
console.log('Project directors-bible (hlhxsuvtfyctyjdcyvaw); run narration lines seed '+new Date().toISOString())
const {data:p,error:pe}=await db.from('projects').select('user_id,title').eq('id',projectId).single();if(pe)throw pe;if(p.title!=='The Long Table')throw Error('wrong_project')
const {data:a,error:ae}=await db.from('assets').select('id').eq('user_id',p.user_id).eq('name_i18n->>en','The builder (Juan)').is('deleted_at',null).single();if(ae)throw ae
const rows=[
[1,3,'For most of history, a life was only heard in pieces. A résumé. A diagnosis. A first impression.'],
[4,7,'We were interpreted long before we were ever perceived.'],
[10,11,"So we built something that doesn't judge. It listens. To everything you have lived, in your own words."],
[13,14,'We call it Autobiographical Intelligence. It knows your story, because you are the one who told it.'],
[17,19,"It doesn't replace you. It extends you."],
[20,24,'One life, heard in full, lights the next.'],
[25,29,'And the next.'],
[30,30,'This is the Extended Human.']
].map(([from,to,text],i)=>({project_id:projectId,user_id:p.user_id,position:i+1,shot_from:from,shot_to:to,text,speaker_asset_id:a.id}))
const {data:existing,error:ee}=await db.from('narration_lines').select('id').eq('project_id',projectId);if(ee)throw ee
if(existing.length)console.log('Narration already exists; preserved without changes')
else{const {error}=await db.from('narration_lines').insert(rows);if(error)throw error;console.log('Seeded 8 narration lines; no generation started')}

}
main().catch(e=>{console.error(e.message??e);process.exitCode=1})
