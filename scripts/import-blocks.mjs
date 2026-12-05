import {createClient} from '@supabase/supabase-js'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
const ref='hlhxsuvtfyctyjdcyvaw';if(!process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(ref))throw Error('wrong_project')
console.log(`Project directors-bible (${ref}); run blocks_${new Date().toISOString()}_${randomUUID()}`)
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY),userId=process.env.IMPORT_USER_ID
if(!userId)throw Error('IMPORT_USER_ID required')
const {data:p,error}=await db.from('projects').select('id').eq('user_id',userId).eq('title','The Long Table').single();if(error)throw error
const {data:existing,error:ee}=await db.from('video_blocks').select('id').eq('project_id',p.id);if(ee)throw ee
if(existing.length)console.log('Preserved existing blocks:',existing.length)
else{const blocks=JSON.parse(await readFile('data/blocks.json','utf8'));const {error}=await db.from('video_blocks').insert(blocks.map(([from,to],i)=>({user_id:userId,project_id:p.id,position:i+1,shot_from:from,shot_to:to})));if(error)throw error;console.log('Imported blocks:',blocks.length)}
