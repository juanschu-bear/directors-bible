import {readFileSync} from 'node:fs'
import {createClient} from '@supabase/supabase-js'
const ref='hlhxsuvtfyctyjdcyvaw',user=process.env.IMPORT_USER_ID
if(process.env.NEXT_PUBLIC_SUPABASE_URL!==`https://${ref}.supabase.co`||!user)throw new Error('Wrong project/user')
console.log(`Project directors-bible (${ref}); run prompt_import_${new Date().toISOString()}_${crypto.randomUUID()}`)
const md=readFileSync('docs/Directors_Bible_Prompt_Library_v0.1.md','utf8'),course=readFileSync('docs/Course_Prompt_Templates.txt','utf8')
const prompts=[...md.matchAll(/## P(\d): ([^\n]+)\n+```\n([\s\S]*?)\n```/g)].map(m=>({slug:`p${m[1]}`,name:m[2],stage:Number(m[1])>=6?Number(m[1])+1:Number(m[1]),text:m[3],placeholders:[...new Set([...m[3].matchAll(/\[([^\[\]\n]+)\]/g)].map(x=>x[1]))]}))
if(prompts.length!==7)throw new Error('Expected all seven original course prompts')
const short=course.indexOf('You are acting as the director, shot interpreter'),long=course.indexOf('AI DIRECTOR — UNIVERSAL SEEDANCE'),sheet=course.indexOf('Using the attached character image as the identity reference'),voice=course.indexOf('Listen to the attached audio')
if([short,long,sheet,voice].some(x=>x<0))throw new Error('Course source sections not found')
prompts.push({slug:'director-master-short',name:'Director Master Prompt (short)',stage:null,text:course.slice(short,long).trim(),placeholders:[]},{slug:'director-master-v2',name:'MASTER PROMPT v2',stage:null,text:course.slice(long,sheet).trim(),placeholders:[]},{slug:'character-sheet',name:'Character Sheet',stage:6,text:course.slice(sheet,voice).trim(),placeholders:[]},{slug:'voice-cloning',name:'Voice Cloning',stage:null,text:course.slice(voice).trim(),placeholders:[]})
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const {error}=await db.from('prompt_versions').upsert(prompts.map(p=>({...p,user_id:user,version:1})),{onConflict:'user_id,slug,version',ignoreDuplicates:true});if(error)throw error
console.log('Imported 11 versioned original prompts; emotion/performance tags are not treated as placeholders')
