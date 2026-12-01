import {test} from 'node:test'
import assert from 'node:assert/strict'
import {takeRequest,clipRequest,formatOf,musicType,validMusicHeader,orderCount,orderText,variantRequest,musicRequest,postedEntry,fixNote} from '../lib/variants-validation'
const id='6a4f3c0e-2f1b-4e0a-9a54-0f6f4f1f2a11'
const base={projectId:id,title:'What if something listened',duration:38.8,width:1920,height:1080,contentType:'video/mp4',size:26_000_000}
test('a version is sorted into the format its picture has',()=>{
 assert.equal(formatOf(1920,1080),'16:9');assert.equal(formatOf(1080,1920),'9:16');assert.equal(formatOf(1080,1080),'1:1');assert.equal(formatOf(1080,1350),'9:16')
})
test('a delivery needs a title, a real size and a known video type',()=>{
 const ok=variantRequest.parse(base);assert.equal(ok.subtitles,'none');assert.deepEqual(ok.plan,{});assert.equal(ok.hook,'')
 assert.throws(()=>variantRequest.parse({...base,title:' '}));assert.throws(()=>variantRequest.parse({...base,contentType:'video/webm'}))
 assert.throws(()=>variantRequest.parse({...base,size:600*1024*1024}));assert.throws(()=>variantRequest.parse({...base,userId:id}))
 assert.throws(()=>variantRequest.parse({...base,plan:{segments:'x'.repeat(200_001)}}))
})
test('music is recognised by its ending when the browser names the type differently',()=>{
 assert.equal(musicType('song.m4a','audio/x-m4a'),'audio/mp4');assert.equal(musicType('song.WAV',''),'audio/wav');assert.equal(musicType('song.mp3','audio/mpeg'),'audio/mpeg');assert.equal(musicType('song.ogg','audio/ogg'),null)
 assert.throws(()=>musicRequest.parse({projectId:id,name:'Track',contentType:'audio/ogg',size:10}))
})
test('a file that only carries an audio name is refused',()=>{
 const b=(s:string)=>new TextEncoder().encode(s)
 assert.equal(validMusicHeader(b('RIFF0000WAVEfmt '),'audio/wav'),true);assert.equal(validMusicHeader(b('ID3\u0004000000000000'),'audio/mpeg'),true)
 assert.equal(validMusicHeader(new Uint8Array([0xff,0xfb,0x90,0,0,0,0,0]),'audio/mpeg'),true);assert.equal(validMusicHeader(b('0000ftypM4A 0000'),'audio/mp4'),true)
 assert.equal(validMusicHeader(b('<html><body>nope'),'audio/mpeg'),false);assert.equal(validMusicHeader(b('RIFF0000AVI LIST'),'audio/wav'),false)
})
test('an order multiplies every choice and names the project',()=>{
 assert.equal(orderCount([3,2,2,1,1]),12);assert.equal(orderCount([3,0,2]),6)
 const text=orderText({project:'Trailer',projectId:id,hooks:['A','B','C'],lengths:[40,25],formats:['16:9','9:16'],subtitles:['none'],music:['none']})
 assert.match(text,/12 versions/);assert.match(text,new RegExp(id));assert.match(text,/A \| B \| C/);assert.match(text,/40 s, 25 s/)
})
test('a correction and a posting are short and of a known kind',()=>{
 assert.equal(fixNote.parse('  bei 0:12 Musik lauter '),'bei 0:12 Musik lauter');assert.throws(()=>fixNote.parse(''));assert.throws(()=>fixNote.parse('x'.repeat(501)))
 assert.deepEqual(postedEntry.parse({platform:'tiktok'}),{platform:'tiktok',account:''});assert.throws(()=>postedEntry.parse({platform:'myspace'}))
})
test('a clip may name its folder, a take needs a voice, a model and a text that fits',()=>{
 const clip={projectId:id,name:'S01',duration:4,width:1920,height:1080,contentType:'video/mp4',size:1000}
 assert.equal(clipRequest.parse(clip).folder,'');assert.equal(clipRequest.parse({...clip,folder:'  Buzzy Originale '}).folder,'Buzzy Originale');assert.throws(()=>clipRequest.parse({...clip,folder:'x'.repeat(81)}))
 const take={projectId:id,voiceId:'v1',voiceName:'George',model:'eleven_v4',text:' Until now. '}
 assert.equal(takeRequest.parse(take).text,'Until now.');assert.throws(()=>takeRequest.parse({...take,text:' '}));assert.throws(()=>takeRequest.parse({...take,text:'x'.repeat(5001)}))
 assert.throws(()=>takeRequest.parse({...take,model:'eleven v4; drop'}));assert.throws(()=>takeRequest.parse({...take,userId:id}))
})
