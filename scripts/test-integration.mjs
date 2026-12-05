import {PDFDocument} from 'pdf-lib'
import ExcelJS from 'exceljs'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { randomBytes } from 'node:crypto'
import { Upload } from 'tus-js-client'
const url=process.env.NEXT_PUBLIC_SUPABASE_URL
assert.equal(url,'https://hlhxsuvtfyctyjdcyvaw.supabase.co','Test only the dedicated directors-bible project')
const run=`m1_integration_${Date.now()}_${crypto.randomUUID().slice(0,8)}`
console.log(`Project directors-bible (hlhxsuvtfyctyjdcyvaw); run ${run}`)
const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const client=()=>createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const check=({data,error})=>{if(error)throw error;return data}
const users=[]; const paths=[]; let browser
const base=process.env.TEST_BASE_URL ?? 'http://localhost:3000'
const password=crypto.randomUUID()+'aA!'
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')
try {
  const anon=client()
  assert.ok((await anon.auth.signUp({email:`${run}@example.com`,password})).error,'Public sign-up must be closed')
  for(const suffix of ['a','b']) {
    const email=`${run}_${suffix}@example.com`
    const {user}=check(await admin.auth.admin.createUser({email,password,email_confirm:true}))
    users.push(user)
  }
  const seed=()=>{
    const r=spawnSync(process.execPath,['scripts/import-seed.mjs'],{env:{...process.env,IMPORT_USER_ID:users[0].id},encoding:'utf8'})
    assert.equal(r.status,0,r.stderr);console.log(r.stdout.trim())
  }
  seed()
  const a=client(),b=client()
  check(await a.auth.signInWithPassword({email:users[0].email,password}))
  check(await b.auth.signInWithPassword({email:users[1].email,password}))
  const project=check(await a.from('projects').select('*').single())
  const shots=check(await a.from('shots').select('*').order('no'))
  assert.equal(shots.length,31)
  assert.equal(check(await a.from('bible_rules').select('*')).length,12)
  check(await a.from('shots').update({notes:'=HYPERLINK("https://example.com")',stillStatus:'frei'}).eq('id',shots[0].id))
  const renameRule=check(await a.from('bible_rules').select('id').limit(1).single())
  check(await a.from('bible_rules').update({name:'Edited rule name'}).eq('id',renameRule.id))
  seed()
  assert.equal(check(await a.from('bible_rules').select('id')).length,12)
  assert.equal(check(await a.from('shots').select('notes,stillStatus').eq('id',shots[0].id).single()).stillStatus,'frei')
  const rule=check(await a.from('bible_rules').select('id').limit(1).single())
  check(await a.from('bible_rules').update({check_text:'Integration recheck test'}).eq('id',rule.id))
  assert.equal(check(await a.from('shots').select('needs_recheck').eq('id',shots[0].id).single()).needs_recheck,true)
  const asset=check(await a.from('assets').insert({project_id:project.id,kind:'character',name:'Temporary integration asset'}).select().single())
  assert.equal(check(await a.from('asset_views').select('id').eq('asset_id',asset.id)).length,5,'Five standard character views')
  const view=check(await a.from('asset_views').select('*').eq('asset_id',asset.id).eq('view','front').single())
  assert.equal(check(await a.from('project_assets').select('asset_id').eq('project_id',project.id)).length,1)
  const secondProject=check(await a.from('projects').insert({title:'Second integration project'}).select().single())
  check(await a.from('project_assets').insert({project_id:secondProject.id,asset_id:asset.id}))
  assert.equal(check(await a.from('project_assets').select('project_id').eq('asset_id',asset.id)).length,2)
  check(await a.from('shots').update({needs_recheck:false}).eq('project_id',project.id))
  const scoped=check(await a.from('bible_rules').insert({project_id:project.id,name:'Scoped test',category:'Test',severity:'blocker',prompt_text:'Keep chair',check_text:'Check chair',applies_to:{shots:[shots[0].id]},status:'approved'}).select().single())
  assert.deepEqual(check(await a.from('shots').select('no').eq('project_id',project.id).eq('needs_recheck',true)).map(x=>x.no),[1])
  check(await a.from('shots').update({needs_recheck:false}).eq('project_id',project.id))
  check(await a.from('bible_rules').update({applies_to:{shots:[shots[1].id]}}).eq('id',scoped.id))
  assert.deepEqual(check(await a.from('shots').select('no').eq('project_id',project.id).eq('needs_recheck',true).order('no')).map(x=>x.no),[1,2])
  const proposal=check(await a.from('rule_proposals').insert({project_id:project.id,source_stage:4,name:'Proposed test',category:'Test',severity:'warning',prompt_text:'Proposal',check_text:'Proposal check',applies_to:{shots:[shots[2].id]}}).select().single())
  const accepted=check(await a.rpc('accept_rule_proposal',{p_id:proposal.id}))
  assert.equal(check(await a.rpc('accept_rule_proposal',{p_id:proposal.id})).id,accepted.id)
  assert.ok((await b.rpc('accept_rule_proposal',{p_id:proposal.id})).error)
  console.log('PASS scoped recheck, old/new scope invalidation and atomic idempotent proposal acceptance')
  const foreignAsset=await b.from('assets').insert({project_id:project.id,kind:'prop',name:'Forbidden'})
  assert.ok(foreignAsset.error,'Cross-owner foreign key rejected')
  browser=await chromium.launch({headless:true})
  const context=await browser.newContext({javaScriptEnabled:false})
  const page=await context.newPage()
  page.setDefaultTimeout(15000)
  page.setDefaultNavigationTimeout(15000)
  for(const [lang,label] of [['de','Anmelden'],['en','Sign in'],['es','Iniciar sesión']]) {
    await page.goto(`${base}/${lang}/login`)
    assert.equal(await page.getByRole('heading',{name:label,exact:true}).textContent(),label)
  }
  const unauth=await context.request.get(`${base}/api/shots`)
  assert.equal(unauth.status(),401)
  await page.goto(`${base}/de`)
  assert.match(page.url(),/\/de\/login$/)
  await page.locator('#email').fill(users[0].email)
  await page.locator('#password').fill(password)
  await Promise.all([page.waitForURL(`${base}/de`),page.getByRole('button',{name:'Anmelden',exact:true}).click()])
  console.log('PASS login in all three languages, password submit without JavaScript, protected pages/API')
  // Force the session metadata to expire, exercising refresh through proxy with real refresh tokens.
  const authCookies=(await context.cookies()).filter(c=>c.name.includes('-auth-token')).sort((x,y)=>x.name.localeCompare(y.name))
  const encoded=authCookies.map(c=>c.value).join('')
  assert.ok(encoded.startsWith('base64-'))
  const session=JSON.parse(Buffer.from(encoded.slice(7),'base64url').toString())
  session.expires_at=1
  const expired='base64-'+Buffer.from(JSON.stringify(session)).toString('base64url')
  const cookieName=authCookies[0].name.replace(/\.\d+$/,'')
  await context.clearCookies({name:new RegExp(cookieName)})
  const chunks=expired.match(/.{1,3000}/g)
  await context.addCookies(chunks.map((value,i)=>({name:chunks.length===1?cookieName:`${cookieName}.${i}`,value,url:base})))
  const list=await context.request.get(`${base}/api/shots`)
  assert.equal(list.status(),200,await list.text())
  assert.equal((await list.json()).length,31)
  const refreshed=(await context.cookies()).filter(c=>c.name.includes('-auth-token')).sort((x,y)=>x.name.localeCompare(y.name)).map(c=>c.value).join('')
  assert.ok(JSON.parse(Buffer.from(refreshed.slice(7),'base64url').toString()).expires_at>1)
  console.log('PASS expired session refreshed and response cookies persisted')
  const upload=async(target)=>{
    const r=await context.request.post(`${base}/api/uploads`,{headers:{origin:base},multipart:{...target,file:{name:'test.png',mimeType:'image/png',buffer:png}}})
    assert.equal(r.status(),201,await r.text())
    const attempt=await r.json();paths.push(attempt.file_path);return attempt
  }
  const attempt=await upload({shotId:shots[0].id})
  assert.equal(attempt.source,'manual');assert.equal(attempt.prompt_used,shots[0].prompt)
  assert.equal((await fetch(attempt.signedUrl)).status,200)
  const detail=await (await context.request.get(`${base}/api/shots?no=1`)).json()
  assert.equal(detail.stillStatus,'pruefung');assert.equal(detail.tries.length,1)
  assert.equal(detail.tries[0].id,attempt.id)
  const listAfter=await (await context.request.get(`${base}/api/shots`)).json()
  assert.ok(listAfter[0].thumbnailUrl);assert.equal(listAfter[0].latestTry.id,attempt.id)
  const bigImage=await sharp(randomBytes(1500*1500*3),{raw:{width:1500,height:1500,channels:3}}).png().toBuffer()
  assert.ok(bigImage.length>4*1024*1024)
  const intentResponse=await context.request.post(`${base}/api/uploads/sign`,{headers:{origin:base},data:{kind:'still',shotId:shots[1].id,contentType:'image/png',size:bigImage.length}})
  assert.equal(intentResponse.status(),200,await intentResponse.text())
  const intent=await intentResponse.json()
  const accessToken=(await a.auth.getSession()).data.session.access_token
  await new Promise((resolve,reject)=>new Upload(bigImage,{endpoint:intent.resumableEndpoint,headers:{'x-signature':intent.token,Authorization:`Bearer ${accessToken}`} ,chunkSize:6*1024*1024,uploadDataDuringCreation:true,metadata:{bucketName:intent.bucket,objectName:intent.path,contentType:'image/png'},onSuccess:resolve,onError:(error)=>reject(new Error(error.message))}).start())
  const completed=await context.request.post(`${base}/api/uploads/complete`,{headers:{origin:base},data:{uploadId:intent.uploadId}})
  assert.equal(completed.status(),200,await completed.text())
  const largeTry=await completed.json();paths.push(largeTry.file_path,largeTry.thumbnail_path)
  assert.ok(largeTry.thumbnailUrl)
  const thumb=await fetch(largeTry.thumbnailUrl);assert.equal(thumb.status,200)
  const thumbMeta=await sharp(Buffer.from(await thumb.arrayBuffer())).metadata();assert.ok(thumbMeta.width<=512)
  const duplicate=await context.request.post(`${base}/api/uploads/complete`,{headers:{origin:base},data:{uploadId:intent.uploadId}})
  assert.equal((await duplicate.json()).id,largeTry.id,'Upload completion is idempotent')
  const oversize=await context.request.post(`${base}/api/uploads/sign`,{headers:{origin:base},data:{kind:'clip',shotId:shots[1].id,contentType:'video/mp4',size:500*1024*1024+1}})
  assert.equal(oversize.status(),400)
  console.log('PASS direct signed resumable upload >4 MiB, stored thumbnail, idempotent completion, 500 MiB bound')
  await upload({assetViewId:view.id})
  assert.equal(check(await a.from('assets').select('still_status').eq('id',asset.id).single()).still_status,'pruefung')
  assert.ok(check(await a.from('asset_views').select('image').eq('id',view.id).single()).image)
  check(await a.rpc('set_view_from_try',{p_view:view.id,p_try:attempt.id}))
  assert.equal(check(await a.from('asset_views').select('image').eq('id',view.id).single()).image,attempt.file_path)
  assert.ok((await b.from('project_assets').insert({project_id:project.id,asset_id:asset.id})).error)
  assert.ok((await b.rpc('set_view_from_try',{p_view:view.id,p_try:attempt.id})).error)
  const bad=await context.request.post(`${base}/api/uploads`,{headers:{origin:base},multipart:{shotId:shots[0].id,file:{name:'fake.png',mimeType:'image/png',buffer:Buffer.from('<svg/>')}}})
  assert.equal(bad.status(),400)
  const csrf=await context.request.post(`${base}/api/uploads`,{headers:{origin:'https://evil.example'},multipart:{shotId:shots[0].id,file:{name:'test.png',mimeType:'image/png',buffer:png}}})
  assert.equal(csrf.status(),403)
  for(const table of ['projects','shots','bible_rules','assets','asset_views','tries','project_assets','shot_references','upload_intents','video_blocks','rule_proposals']) {
    assert.equal(check(await b.from(table).select('*')).length,0,`RLS ${table}`)
    const anonymous=await anon.from(table).select('*'); assert.ok(anonymous.error || anonymous.data.length===0)
  }
  assert.ok((await b.storage.from('production-media').createSignedUrl(attempt.file_path,60)).error)
  const forbidden=await b.storage.from('production-media').upload(`${users[0].id}/forbidden.png`,png,{contentType:'image/png'})
  assert.ok(forbidden.error)
  const publicUrl=a.storage.from('production-media').getPublicUrl(attempt.file_path).data.publicUrl
  assert.notEqual((await fetch(publicUrl)).status,200)
  const text=await context.request.get(`${base}/api/exports?format=txt&shots=1,2,3,4`)
  assert.equal(text.status(),200)
  assert.equal(((await text.text()).match(/^Shot \d/gm)??[]).length,4)
  const csv=await context.request.get(`${base}/api/exports?format=csv`)
  assert.equal(csv.status(),200);assert.ok((await csv.text()).includes("'=HYPERLINK"))
  const pdf=await context.request.get(`${base}/api/exports?format=pdf&shots=1,2,3,4`);assert.equal(pdf.status(),200);assert.ok((await PDFDocument.load(await pdf.body())).getPageCount()>0)
  const xlsx=await context.request.get(`${base}/api/exports?format=xlsx`);assert.equal(xlsx.status(),200);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(await xlsx.body());assert.equal(workbook.worksheets[0].rowCount,32)
  check(await a.rpc('decide_try',{p_try:attempt.id,p_decision:'approved'}))
  const zip=await context.request.get(`${base}/api/exports?format=zip`);assert.equal(zip.status(),200)
  const exportDir=await mkdtemp(join(tmpdir(),'db-export-test-'));try{await writeFile(join(exportDir,'project.zip'),await zip.body());const checkZip=spawnSync('unzip',['-t',join(exportDir,'project.zip')],{encoding:'utf8'});assert.equal(checkZip.status,0,checkZip.stderr);assert.ok(checkZip.stdout.includes(`media/still/${attempt.id}.png`));assert.ok(checkZip.stdout.includes('rules.json'))}finally{await rm(exportDir,{recursive:true,force:true})}
  for(const lang of ['de','en','es'])assert.equal((await context.request.get(`${base}/api/buzzy/connect?lang=${lang}`)).status(),200)
  console.log('PASS PDF, XLSX, streamed ZIP with approved media and localized Buzzy connection page')
  const recovery=check(await admin.auth.admin.generateLink({type:'recovery',email:users[0].email,options:{redirectTo:`${base}/api/auth/confirm?next=/es/account`}}))
  const resetContext=await browser.newContext({javaScriptEnabled:false}),resetPage=await resetContext.newPage()
  await resetPage.goto(`${base}/api/auth/confirm?token_hash=${encodeURIComponent(recovery.properties.hashed_token)}&type=recovery&next=/es/account`)
  assert.ok(resetPage.url().endsWith('/es/account'))
  const changedPassword=crypto.randomUUID()+'aA!';await resetPage.locator('input[name="password"]').fill(changedPassword);await resetPage.locator('input[name="repeat"]').fill(changedPassword)
  await resetPage.locator('form').filter({has:resetPage.locator('input[name="repeat"]')}).locator('button[type="submit"]').click();await resetPage.waitForURL('**/es/account?state=saved')
  check(await client().auth.signInWithPassword({email:users[0].email,password:changedPassword}));assert.ok((await client().auth.signInWithPassword({email:users[0].email,password})).error)
  const reused=await resetContext.request.get(`${base}/api/auth/confirm?token_hash=${encodeURIComponent(recovery.properties.hashed_token)}&type=recovery&next=/es/account`);assert.ok(reused.url().includes('/es/reset?state=link'))
  await resetContext.close();console.log('PASS recovery token exchange, Spanish account password change without JavaScript, old password rejected, one-use token; no email sent')

  assert.equal((await context.request.get(`${base}/api/exports?shots=1,999`)).status(),404)
  assert.equal((await context.request.get(`${base}/api/exports?shots=1-4`)).status(),400)
  console.log('PASS 31 shots/12 rules, repeatable import, shot and asset uploads, private URLs, six-table RLS, foreign keys, invalid uploads, CSRF, rule invalidation, text/CSV exports')
} catch(error) {
  console.error('INTEGRATION FAILURE',error.message); throw new Error(error.message)
} finally {
  if(browser) await browser.close()
  if(paths.length) check(await admin.storage.from('production-media').remove(paths))
  for(const user of users) {
    // Delete any object whose metadata commit succeeded but whose HTTP assertion failed.
    const {data:objects}=await admin.storage.from('production-media').list(user.id)
    if(objects?.length) check(await admin.storage.from('production-media').remove(objects.map(o=>`${user.id}/${o.name}`)))
    check(await admin.auth.admin.deleteUser(user.id))
  }
  console.log('Temporary test users, rows and media removed')
}
