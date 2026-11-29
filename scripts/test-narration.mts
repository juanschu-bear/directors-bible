import {createClient} from '@supabase/supabase-js'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {submitJob} from '../lib/buzzy/runner'
import {ElevenClient} from '../lib/elevenlabs/client'
import seed from '../data/shots.json'
const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!),client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!)
function ok<R extends {data:unknown;error:unknown}>(r:R):NonNullable<R['data']>{if(r.error)throw r.error;return r.data as NonNullable<R['data']>}
let uid='';const paths:string[]=[]
try{
 const email=`narration-${randomUUID()}@example.com`,password=randomUUID()+'Aa1!';uid=ok(await admin.auth.admin.createUser({email,password,email_confirm:true})).user!.id;ok(await client.auth.signInWithPassword({email,password}));const p=ok(await client.from('projects').insert({title:'Narration test',user_id:uid,monthly_credit_limit:100}).select().single());ok(await client.from('shots').insert(seed.slice(0,3).map(s=>({...s,project_id:p.id,user_id:uid}))))
 const first=ok(await client.rpc('save_narration',{p_project:p.id,p_lines:[{shotFrom:1,shotTo:3,text:'Original text',speakerId:null}]}))[0]
 const take=ok(await admin.from('tries').insert({user_id:uid,kind:'narration',narration_line_id:first.id,prompt_used:'Original text',file_path:uid+'/fixture.mp3',source:'manual',decision:'approved'}).select().single())
 const same=ok(await client.rpc('save_narration',{p_project:p.id,p_lines:[{shotFrom:1,shotTo:2,text:'Original text',speakerId:null}]}))[0];assert.equal(same.id,first.id);assert.equal(ok(await client.from('tries').select('decision').eq('id',take.id).single()).decision,'approved')
 ok(await client.rpc('save_narration',{p_project:p.id,p_lines:[{id:first.id,shotFrom:1,shotTo:3,text:'New text',speakerId:null}]}));assert.equal(ok(await client.from('tries').select('decision').eq('id',take.id).single()).decision,'pending');assert.ok((await client.rpc('decide_try',{p_try:take.id,p_decision:'approved'})).error)
 const base={user_id:uid,project_id:p.id,narration_line_id:first.id,kind:'narration',model:'eleven_v4',prompt:'New text',parameters:{voiceId:'v',provider:'elevenlabs',mode:'text_to_speech'},credits:0,max_attempts:1}
 assert.ok((await admin.from('production_jobs').insert({...base,max_attempts:2})).error)
 const j=ok(await admin.from('production_jobs').insert({...base,voice_source:'account'}).select().single());ok(await admin.rpc('reserve_job',{p_job:j.id,p_user:uid,p_attempt:1}));let calls=0;const provider=new ElevenClient('fake',async()=>{calls++;return new Response(new Uint8Array([73,68,51,1]),{headers:{'content-type':'audio/mpeg'}})})
 assert.equal(await submitJob(j.id,undefined,provider),'complete');await submitJob(j.id,undefined,provider);assert.equal(calls,1)
 const t=ok(await admin.from('tries').select('*').eq('job_id',j.id).single());paths.push(t.file_path);assert.equal(t.kind,'narration');assert.equal(t.narration_line_id,first.id);ok(await client.rpc('decide_try',{p_try:t.id,p_decision:'approved'}))
 const b=ok(await admin.from('production_jobs').insert(base).select().single());ok(await admin.rpc('reserve_job',{p_job:b.id,p_user:uid,p_attempt:1}));let buzzy=0;const fake={async call(tool:string){assert.equal(tool,'generate_audio');buzzy++;return {task_id:'narration-test'}}};await submitJob(b.id,fake);await submitJob(b.id,fake);assert.equal(buzzy,1)
 assert.ok((await client.rpc('save_narration',{p_project:p.id,p_lines:[]})).error,'running narration cannot be removed')
 console.log('PASS narration save preserves IDs/takes, edit revokes approval, stale approval blocked, account/Buzzy exactly once, no retries, running edit guarded')
}finally{if(paths.length)await admin.storage.from('production-media').remove(paths);if(uid)await admin.auth.admin.deleteUser(uid)}
