import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ElevenClient,ElevenError} from '../lib/elevenlabs/client'
import {libraryQuery} from '../lib/elevenlabs/library-contracts'
const transport=(f:(url:string,init:RequestInit)=>Promise<Response>)=>f as typeof fetch
test('shared filters, repeated lists, pagination and token cost',async()=>{
 let charged=0
 const client=new ElevenClient('key',transport(async url=>{const u=new URL(url);if(u.pathname==='/v2/voices')return Response.json({voices:[{voice_id:'copy',name:'Mine',sharing:{original_voice_id:'original',public_owner_id:'owner'}}],has_more:false});assert.equal(u.searchParams.get('page_size'),'30');assert.equal(u.searchParams.get('page'),'3');assert.equal(u.searchParams.get('language'),'de');assert.equal(u.searchParams.get('search'),'calm');assert.equal(u.searchParams.get('gender'),'female');assert.equal(u.searchParams.get('age'),'old');assert.equal(u.searchParams.get('accent'),'german');assert.deepEqual(u.searchParams.getAll('use_cases'),['audiobook','narrative']);return Response.json({voices:[{voice_id:'original',public_owner_id:'owner',name:'Shared',language:'de'},{voice_id:'new',public_owner_id:'owner',name:'New'}],has_more:true,total_count:80})}))
 const result=await client.library({page:3,language:'de',search:'calm',gender:'female',age:'old',accent:'german',use_cases:['audiobook','narrative']},async n=>{charged=n});assert.equal(charged,2);assert.equal(result.hasMore,true);assert.equal(result.total,80);assert.equal(result.voices[0].inAccount,true);assert.equal(result.voices[1].inAccount,false)
 assert.equal(libraryQuery({page:1000000,pageSize:100}).cost,600);assert.throws(()=>libraryQuery({page:-1}));assert.throws(()=>libraryQuery({pageSize:101}))
})
test('add returns assigned ID and existing copy never posts',async()=>{
 let posts=0,exists=false
 const c=new ElevenClient('key',transport(async(url,init)=>{if(url.includes('/v2/voices'))return Response.json({voices:exists?[{voice_id:'copy',name:'Saved',sharing:{original_voice_id:'v',public_owner_id:'owner'}}]:[],has_more:false});posts++;assert.equal(new URL(url).pathname,'/v1/voices/add/owner/v');assert.deepEqual(JSON.parse(init.body as string),{new_name:'Saved'});exists=true;return Response.json({voice_id:'copy'})}))
 assert.deepEqual(await c.addLibraryVoice({publicOwnerId:'owner',voiceId:'v',name:'Saved'}),{voiceId:'copy',name:'Saved'});assert.deepEqual(await c.addLibraryVoice({publicOwnerId:'owner',voiceId:'v',name:'Other'}),{voiceId:'copy',name:'Saved',already:true});assert.equal(posts,1)
})
test('three library errors and local limiter never retries upstream',async()=>{
 for(const [status,code,expected] of [[429,'rate_limit_exceeded','elevenlabs_rate_limited'],[400,'maximum_voice_limit_reached','elevenlabs_voice_limit'],[403,'voice_not_shareable','elevenlabs_voice_not_shareable']] as const){const c=new ElevenClient('key',transport(async url=>url.includes('/v2/voices')?Response.json({voices:[],has_more:false}):Response.json({detail:{status:code}},{status})));await assert.rejects(c.addLibraryVoice({publicOwnerId:'o',voiceId:'v',name:'N'}),e=>e instanceof ElevenError&&e.code===expected)}
 let requests=0;const c=new ElevenClient('key',async()=>{requests++;return Response.json({})});await assert.rejects(c.library({},async()=>{throw new ElevenError('elevenlabs_rate_limited',429)}),/elevenlabs_rate_limited/);assert.equal(requests,0)
})
