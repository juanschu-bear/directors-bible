import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const userId = process.env.IMPORT_USER_ID
if (!url || !key || !userId) throw new Error('Set URL, service role key and IMPORT_USER_ID')
if (!/^https:\/\/hlhxsuvtfyctyjdcyvaw\.supabase\.co$/.test(url)) throw new Error('Expected project directors-bible (hlhxsuvtfyctyjdcyvaw)')
console.log(`Project directors-bible (hlhxsuvtfyctyjdcyvaw); import run seed_${new Date().toISOString()}_${crypto.randomUUID()}`)
const db = createClient(url,key,{ auth:{ persistSession:false, autoRefreshToken:false } })
const check = ({ data,error }) => { if(error) throw error; return data }
check(await db.auth.admin.getUserById(userId))
check(await db.from('projects').upsert({ user_id:userId,title:'The Long Table',target_length:90.5,language:'en',aspect_ratio:'16:9' },{ onConflict:'user_id,title', ignoreDuplicates:true }))
const project = check(await db.from('projects').select('id').eq('user_id',userId).eq('title','The Long Table').single())
const rules=JSON.parse(readFileSync(new URL('../data/bible-rules.json',import.meta.url),'utf8'))
const shots=JSON.parse(readFileSync(new URL('../data/shots.json',import.meta.url),'utf8'))
if(shots.length!==31 || rules.length!==12) throw new Error('Unexpected seed counts')
// Rules first: inserting rules invalidates only already-existing stills. Re-runs preserve edits.
check(await db.from('bible_rules').upsert(rules.map(r=>({...r,seed_key:r.category.toLowerCase(),user_id:userId,project_id:project.id})),{onConflict:'project_id,seed_key',ignoreDuplicates:true}))
check(await db.from('shots').upsert(shots.map(s=>({...s,user_id:userId,project_id:project.id})),{onConflict:'project_id,no',ignoreDuplicates:true}))
console.log(JSON.stringify({projectId:project.id,shots:check(await db.from('shots').select('id').eq('project_id',project.id)).length,rules:check(await db.from('bible_rules').select('id').eq('project_id',project.id)).length}))
