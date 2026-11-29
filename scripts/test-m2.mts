import {saveAccount,accountClient} from '../lib/elevenlabs/account'
import {ElevenClient} from '../lib/elevenlabs/client'
import {unseal} from '../lib/buzzy/crypto'
import {createClient} from '@supabase/supabase-js'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {submitJob,pollJob,checkJob} from '../lib/buzzy/runner'
import {runSupervisor} from '../lib/supervisor/runner'
import {createRelay,processRelay,type RelayTransport} from '../lib/buzzy/relay'
import type {AIProvider} from '../lib/ai/provider'
import type {BuzzyProvider} from '../lib/buzzy/contracts'
import seed from '../data/shots.json'
const url=process.env.NEXT_PUBLIC_SUPABASE_URL!,admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!),user=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!),other=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!)
const accounts:string[]=[],objects:string[]=[]
function ok<R extends {data:unknown;error:unknown}>(r:R):NonNullable<R['data']>{if(r.error)throw r.error;return r.data as NonNullable<R['data']>}
try{
 const email=`m2-${randomUUID()}@example.com`,password=randomUUID()+'Aa1!';const u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true})).user!;accounts.push(u.id);ok(await user.auth.signInWithPassword({email,password}))
 const e2=`m2-${randomUUID()}@example.com`;const u2=ok(await admin.auth.admin.createUser({email:e2,password,email_confirm:true})).user!;accounts.push(u2.id);ok(await other.auth.signInWithPassword({email:e2,password}))
 const p=ok(await user.from('projects').insert({user_id:u.id,title:'Isolated M2 test',monthly_credit_limit:10}).select().single())
 const shots=ok(await user.from('shots').insert(seed.slice(0,3).map(s=>({...s,user_id:u.id,project_id:p.id}))).select())
 const block=ok(await user.from('video_blocks').insert({user_id:u.id,project_id:p.id,position:1,shot_from:1,shot_to:3}).select().single())
 ok(await user.rpc('edit_blocks',{p_project:p.id,p_operation:'split',p_ids:[block.id],p_cut:1}));let blocks=ok(await user.from('video_blocks').select('*').eq('project_id',p.id).is('archived_at',null).order('position'));assert.equal(blocks.length,2)
 ok(await user.rpc('edit_blocks',{p_project:p.id,p_operation:'reorder',p_ids:blocks.map(b=>b.id).reverse()}));ok(await user.rpc('edit_blocks',{p_project:p.id,p_operation:'reorder',p_ids:blocks.map(b=>b.id)}))
 ok(await user.rpc('edit_blocks',{p_project:p.id,p_operation:'merge',p_ids:blocks.map(b=>b.id)}));blocks=ok(await user.from('video_blocks').select('*').eq('project_id',p.id).is('archived_at',null));assert.equal(blocks.length,1);assert.equal(blocks[0].shot_to,3)
 assert.ok((await other.rpc('edit_blocks',{p_project:p.id,p_operation:'split',p_ids:[block.id],p_cut:1})).error)
 const path=`${u.id}/fixture.png`;objects.push(path);ok(await admin.storage.from('production-media').upload(path,await sharp({create:{width:64,height:64,channels:3,background:'#52789a'}}).png().toBuffer(),{contentType:'image/png'}))
 const signed=ok(await admin.storage.from('production-media').createSignedUrl(path,300));process.env.BUZZY_MEDIA_HOSTS=new URL(url).hostname
 const base={user_id:u.id,project_id:p.id,kind:'image',shot_id:shots[0].id,model:'synthetic-fixture',prompt:'Synthetic test image',parameters:{resolution:'1k',aspect_ratio:'16:9'},credits:8,max_attempts:1}
 const jobs=ok(await admin.from('production_jobs').insert([base,{...base,shot_id:shots[1].id}]).select())
 const reserves=await Promise.all(jobs.map(j=>admin.rpc('reserve_job',{p_job:j.id,p_user:u.id,p_attempt:1})));assert.equal(reserves.filter(r=>!r.error).length,1,'atomic limit prevents concurrent overspend')
 const j=jobs[reserves.findIndex(r=>!r.error)]
 let submissions=0
 const fake:BuzzyProvider={async call(tool){if(tool==='generate_image'){submissions++;return {task_id:'fixture-task',status:'pending'}}if(tool==='get_task')return {task_id:'fixture-task',status:'completed',url:signed.signedUrl,content_type:'image/png',credits:8};throw Error('unexpected_tool')}}
 assert.equal(await submitJob(j.id,fake),'polling');assert.equal(await submitJob(j.id,fake),'polling');assert.equal(submissions,1)
 const poll=await pollJob(j.id,fake);assert.ok(poll.tryId)
 const t=ok(await admin.from('tries').select('*').eq('id',poll.tryId).single());objects.push(t.file_path,t.thumbnail_path)
 const run=ok(await admin.from('supervisor_runs').insert({user_id:u.id,try_id:t.id}).select().single())
 const ai:AIProvider={async stream(request){const input=JSON.parse(request.prompt);return {text:JSON.stringify({verdict:'pass',checks:input.rules.map((r:{id:string})=>({ruleId:r.id,result:'pass',note:'Synthetic fixture check'})),promptFix:''}),model:'recorded-fixture',usage:{input_tokens:0,output_tokens:0}}}}
 const result=await runSupervisor(run.id,ai) as {verdict:string};assert.equal(result.verdict,'pass')
 assert.equal(await checkJob(j.id),false,'complete supervisor result reused without live call')
 assert.equal(ok(await user.from('shots').select('stillStatus').eq('id',t.shot_id).single()).stillStatus,'frei')
 ok(await user.rpc('decide_try',{p_try:t.id,p_decision:'approved'}));assert.equal(ok(await user.from('shots').select('stillStatus').eq('id',t.shot_id).single()).stillStatus,'frei')
 assert.equal(ok(await user.from('credit_ledger').select('*').eq('job_id',j.id))[0].status,'spent')
 for(const table of ['production_jobs','credit_ledger','supervisor_runs','media_exports','model_catalog'])assert.deepEqual(ok(await other.from(table).select('*')),[])
 assert.ok((await user.from('buzzy_connections').select('*')).error);assert.ok((await user.from('buzzy_oauth_states').select('*')).error)
 ok(await user.from('projects').update({monthly_credit_limit:100}).eq('id',p.id))
 const retryJob=ok(await admin.from('production_jobs').insert({...base,max_attempts:3}).select().single());ok(await admin.rpc('reserve_job',{p_job:retryJob.id,p_user:u.id,p_attempt:1}))
 let retrySubmissions=0
 const retryProvider:BuzzyProvider={async call(tool,input){if(tool==='generate_image')return {task_id:`retry-${++retrySubmissions}`,status:'pending'};if(tool==='get_task')return {task_id:input.task_id,status:'completed',url:signed.signedUrl,content_type:'image/png',credits:8};throw Error('unexpected_tool')}}
 const fixAI:AIProvider={async stream(request){const input=JSON.parse(request.prompt);return {text:JSON.stringify({verdict:'fix',checks:input.rules.map((r:{id:string})=>({ruleId:r.id,result:r.id==='composition'?'fail':'pass',note:'Fixture framing mismatch'})),promptFix:'Correct the framing.'}),model:'fixture',usage:{input_tokens:0,output_tokens:0}}}}
 for(let attempt=1;attempt<=3;attempt++){
  assert.equal(await submitJob(retryJob.id,retryProvider),'polling');const poll=await pollJob(retryJob.id,retryProvider);assert.ok(poll.tryId)
  const t=ok(await admin.from('tries').select('*').eq('id',poll.tryId).single());objects.push(t.file_path,t.thumbnail_path)
  const r=ok(await admin.from('supervisor_runs').insert({user_id:u.id,try_id:t.id}).select().single());await runSupervisor(r.id,fixAI)
  assert.equal(await checkJob(retryJob.id),attempt<3)
 }
 assert.equal(retrySubmissions,3);assert.equal(ok(await user.from('production_jobs').select('status,attempt').eq('id',retryJob.id).single()).status,'needs_juan')
 assert.equal(ok(await user.from('tries').select('id').eq('job_id',retryJob.id)).length,3);assert.equal(ok(await user.from('credit_ledger').select('amount').eq('job_id',retryJob.id)).reduce((s,r)=>s+r.amount,0),24)
 const clipJob=ok(await admin.from('production_jobs').insert({...base,kind:'clip',max_attempts:1}).select().single());ok(await admin.rpc('reserve_job',{p_job:clipJob.id,p_user:u.id,p_attempt:1}));ok(await admin.from('production_jobs').update({status:'checking'}).eq('id',clipJob.id))
 const clipTry=ok(await admin.from('tries').insert({user_id:u.id,shot_id:shots[1].id,kind:'clip',source:'buzzy',file_path:path,job_id:clipJob.id,job_attempt:1,decision:'pending'}).select().single())
 ok(await admin.from('supervisor_runs').insert({user_id:u.id,try_id:clipTry.id,status:'complete',result:{verdict:'fix',checks:[],promptFix:'Fix'}}));assert.equal(await checkJob(clipJob.id),false);assert.equal(ok(await user.from('production_jobs').select('attempt,status').eq('id',clipJob.id).single()).attempt,1)
 console.log('PASS three image attempts retained with three credit entries; no fourth attempt; clip fix never retries')
 const capability=await createRelay(u.id,'generate_image',{model:'fixture',prompt:'exact prompt'});let forwarded=0
 const transport:RelayTransport=async(_relay,message)=>{forwarded++;await new Promise(r=>setTimeout(r,30));return {jsonrpc:'2.0',id:message.id,result:{content:[{type:'text',text:'{"task_id":"one-paid-task","status":"pending"}'}]}}}
 const call={jsonrpc:'2.0' as const,id:1,method:'tools/call',params:{name:'generate_image',arguments:{model:'fixture',prompt:'exact prompt'}}}
 const altered=await processRelay(capability.token,{...call,params:{name:'generate_image',arguments:{model:'other',prompt:'exact prompt'}}},undefined,transport);assert.ok(altered&&'error' in altered);assert.equal(forwarded,0)
 await Promise.all([processRelay(capability.token,call,undefined,transport),processRelay(capability.token,{...call,id:2},undefined,transport)]);assert.equal(forwarded,1)
 const replay=await processRelay(capability.token,{...call,id:3},undefined,transport);assert.ok(replay&&'result' in replay);assert.equal(forwarded,1)
 assert.ok((await user.from('buzzy_relay_calls').select('*')).error)
 console.log('PASS exact-call MCP relay: altered model rejected before upstream, concurrent duplicates forwarded once, cached replay, private capability storage')
 console.log('M2 integration: split/merge/reorder, cross-owner denial, atomic credit cap, one submission, generated image storage, fake supervisor, explicit approval, ledger, private OAuth tables passed. No live generation or Claude calls.')

 const vjob=ok(await admin.from('production_jobs').insert({...base,kind:'voice',model:'eleven_v4',credits:0,parameters:{provider:'elevenlabs',mode:'text_to_speech',voiceId:'test-voice'},max_attempts:1}).select().single())
 ok(await admin.rpc('reserve_job',{p_job:vjob.id,p_user:u.id,p_attempt:1}))
 let voiceCalls=0
 const vf:BuzzyProvider={async call(tool,input){assert.equal(tool,'generate_audio');assert.equal(input.voiceId,'test-voice');assert.equal(input.image_urls,undefined);voiceCalls++;return {task_id:'voice-fixture'}}}
 assert.equal(await submitJob(vjob.id,vf),'polling');await submitJob(vjob.id,vf);assert.equal(voiceCalls,1)
 assert.ok((await admin.from('production_jobs').insert({...base,kind:'voice',max_attempts:2})).error)
 const before=ok(await user.from('shots').select('clipStatus').eq('id',shots[0].id).single())
 const vt=ok(await admin.from('tries').insert({user_id:u.id,shot_id:shots[0].id,kind:'voice',file_path:u.id+'/voice.wav',source:'buzzy',decision:'pending'}).select().single())
 ok(await user.rpc('decide_try',{p_try:vt.id,p_decision:'approved'}))
 assert.equal(ok(await user.from('shots').select('clipStatus').eq('id',shots[0].id).single()).clipStatus,before.clipStatus)
 assert.deepEqual(ok(await other.from('tries').select('*').eq('id',vt.id)),[])
 console.log('PASS voice submit once, DB retry prohibition, owner isolation, approval preserves clip state')

 await assert.rejects(accountClient(u.id),/elevenlabs_not_connected/)
 const validate=new ElevenClient('test-key',async()=>Response.json({voices:[],has_more:false}))
 await saveAccount(u.id,'test-key',validate)
 const stored=ok(await admin.from('elevenlabs_connections').select('*').eq('user_id',u.id).single());assert.equal(stored.key_hint,'-key');assert.ok(!stored.key_ciphertext.includes('test-key'));assert.equal(unseal(stored.key_ciphertext,'elevenlabs:'+u.id),'test-key');assert.ok((await user.from('elevenlabs_connections').select('*')).error)
 await assert.rejects(saveAccount(u.id,'bad-key',new ElevenClient('bad-key',async()=>Response.json({}, {status:401}))),/elevenlabs_key_invalid/)
 assert.equal(ok(await admin.from('elevenlabs_connections').select('key_hint').eq('user_id',u.id).single()).key_hint,'-key')
 const aj=ok(await admin.from('production_jobs').insert({...base,kind:'voice',voice_source:'account',credits:0,character_count:5,parameters:{voiceId:'test-voice'},max_attempts:1}).select().single());ok(await admin.rpc('reserve_job',{p_job:aj.id,p_user:u.id,p_attempt:1}))
 let directCalls=0;const direct=new ElevenClient('test-key',async()=>{directCalls++;return new Response(new Uint8Array([73,68,51,1]),{headers:{'content-type':'audio/mpeg'}})})
 const noBuzzy:BuzzyProvider={async call(){throw Error('account job must not call Buzzy')}}
 assert.equal(await submitJob(aj.id,noBuzzy,direct),'complete');await submitJob(aj.id,noBuzzy,direct);assert.equal(directCalls,1)
 const at=ok(await admin.from('tries').select('*').eq('job_id',aj.id).single());objects.push(at.file_path);assert.equal(at.source,'elevenlabs');assert.equal(at.actual_credits,0);assert.equal(at.decision,'pending')
 const costs=await Promise.all([400,400].map(cost=>admin.rpc('consume_voice_library',{p_user:u.id,p_cost:cost})));assert.equal(costs.filter(r=>ok(r)).length,1);assert.equal(ok(await admin.rpc('consume_voice_library',{p_user:u.id,p_cost:200})),true);assert.equal(ok(await admin.rpc('consume_voice_library',{p_user:u.id,p_cost:1})),false);assert.ok((await user.rpc('consume_voice_library',{p_user:u.id,p_cost:1})).error);console.log('PASS shared-voice sliding budget: concurrent 400-token requests, 600 ceiling, browser RPC denied')
 console.log('PASS encrypted ElevenLabs key storage, invalid key preserves existing key, private access, direct/Buzzy routing and no resubmit')
}catch(e){console.error(e instanceof Error?e.message:(e as {message?:string}).message??'integration_failed');process.exitCode=1}
finally{if(objects.length)await admin.storage.from('production-media').remove(objects.filter(Boolean));for(const id of accounts)await admin.auth.admin.deleteUser(id)}
