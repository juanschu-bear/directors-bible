import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ElevenClient,ElevenError} from '../lib/elevenlabs/client'
const transport=(f:(url:string,init:RequestInit)=>Promise<Response>)=>f as typeof fetch
test('key validation uses v2 page_size=1 and API key header',async()=>{
 const client=new ElevenClient('secret',transport(async(url,init)=>{assert.match(url,/v2\/voices\?page_size=1/);assert.equal((init.headers as Record<string,string>)['xi-api-key'],'secret');return Response.json({voices:[],has_more:false})}));await client.validate()
})
test('account voices follows pagination and forwards search',async()=>{
 let calls=0;const c=new ElevenClient('secret',transport(async(url)=>{const u=new URL(url);assert.equal(u.searchParams.get('search'),'older');assert.equal(u.searchParams.get('page_size'),'100');calls++;if(calls===2)assert.equal(u.searchParams.get('next_page_token'),'next');return Response.json({voices:[{voice_id:String(calls),name:'Voice',category:'cloned'}],has_more:calls===1,next_page_token:calls===1?'next':null})}));assert.equal((await c.voices('older')).length,2);assert.equal(calls,2)
})
test('account speech sends exact v4 text and returns binary without retry',async()=>{
 let calls=0;const c=new ElevenClient('secret',transport(async(url,init)=>{calls++;assert.match(url,/text-to-speech\/voice-id/);assert.deepEqual(JSON.parse(init.body as string),{text:'Hello',model_id:'eleven_v4'});return new Response(new Uint8Array([73,68,51,1]),{headers:{'content-type':'audio/mpeg'}})}));assert.equal((await c.speak('voice-id','Hello')).length,4);assert.equal(calls,1)
})
test('provider failures have stable codes without provider body or secrets',async()=>{
 for(const [status,detail,code] of [[401,'invalid_api_key','elevenlabs_key_invalid'],[402,'quota_exceeded','elevenlabs_quota'],[400,'quota_exceeded','elevenlabs_quota'],[404,'voice_not_found','elevenlabs_voice_unavailable'],[500,'secret echoed','elevenlabs_failed']] as const){let calls=0;const c=new ElevenClient('secret',transport(async()=>{calls++;return Response.json({detail:{status:detail,message:'secret'}},{status})}));await assert.rejects(c.speak('v','x'),e=>e instanceof ElevenError&&e.code===code&&e.status===status&&!e.message.includes('secret'));assert.equal(calls,1)}
 assert.equal(new ElevenError('elevenlabs_not_connected').message,'elevenlabs_not_connected')
})
