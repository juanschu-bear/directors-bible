import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'
import type {Database} from '../lib/supabase/database.types'
import {runStageWithClient} from '../lib/ai/stage-runner'
import type {AIProvider} from '../lib/ai/provider'
import fixtures from '../tests/fixtures/stages.json'
import shots from '../data/shots.json'
import {standardViews} from '../lib/stage-contract'
const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;assert.equal(url,'https://hlhxsuvtfyctyjdcyvaw.supabase.co')
const admin=createClient<Database>(url,process.env.SUPABASE_SERVICE_ROLE_KEY!),db=createClient<Database>(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{auth:{persistSession:false}})
const password=crypto.randomUUID()+'aA!',email=`stages_${crypto.randomUUID()}@example.com`
const created=await admin.auth.admin.createUser({email,password,email_confirm:true});if(created.error)throw created.error
const user=created.data.user
try{
 const login=await db.auth.signInWithPassword({email,password});if(login.error)throw login.error
 const project=await db.from('projects').insert({title:'Stage fixture project'}).select().single();if(project.error)throw project.error
 const runs:string[]=[]
 for(let stage=1;stage<=8;stage++){
  const prompt=await db.from('prompt_versions').insert({slug:`test-${stage}`,name:`Stage ${stage}`,stage,version:1,text:'[idea]',placeholders:['idea']}).select().single();if(prompt.error)throw prompt.error
  let output:unknown=fixtures[String(stage) as keyof typeof fixtures]
  if(stage===6){const assets=await db.from('assets').select('id').eq('kind','character').single();if(assets.error)throw assets.error;output={text:'Five views',sheets:[{assetId:assets.data.id,views:standardViews.map(view=>({view,prompt:`Character ${view}`}))}]}}
  if(stage===8)output={text:'Two shots',shots:shots.slice(0,2).map(s=>({...s,references:[]}))}
  const fake:AIProvider={async stream(_request,onText){const text=JSON.stringify(output);onText(text);return {text,model:'fixture-replay',usage:{input_tokens:0,output_tokens:0}}}}
  const run=await runStageWithClient(db,user.id,project.data.id,{stage,promptVersionId:prompt.data.id,values:{idea:'Synthetic fixture'}},()=>{},fake,'fixture-replay');runs.push(run.id)
  assert.equal(run.status,'draft')
  const approved=await db.rpc('approve_stage',{p_id:run.id});if(approved.error)throw approved.error;assert.equal(approved.data.status,'approved')
 }
 assert.equal((await db.from('shots').select('id').is('archived_at',null)).data?.length,2)
 assert.equal((await db.from('rule_proposals').select('id')).data?.length,2)
 assert.equal((await db.from('asset_views').select('id')).data?.length,5)
 const reopen=await db.rpc('reopen_stage',{p_id:runs[3]});if(reopen.error)throw reopen.error
 assert.equal((await db.from('stage_runs').select('id').eq('status','outdated')).data?.length,4)
 assert.equal((await db.from('shots').select('id')).data?.length,2)
 console.log('PASS all eight stages through injected fixtures, approval effects, five views, proposals, shot writes and downstream invalidation; history preserved')
}finally{const deleted=await admin.auth.admin.deleteUser(user.id);if(deleted.error)throw deleted.error;console.log('Stage fixture account removed')}
