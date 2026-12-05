import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {extractClipFrames,runMediaScript} from '../lib/media-compute'
import {finalCutScript} from '../lib/final-cut-script'
const dir=await mkdtemp(join(tmpdir(),'db-media-test-'))
const server=createServer(async(req,res)=>{if(req.method==='PUT'){const parts=[];for await(const c of req)parts.push(c);await writeFile(join(dir,'output.mp4'),Buffer.concat(parts));res.end('ok')}else{res.setHeader('Content-Type','video/mp4');res.end(await readFile(join(dir,req.url==='/voice'?'voice.wav':'input.mp4')))}})
try{
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=red:s=320x180:d=1.5:r=24','-f','lavfi','-i','color=blue:s=320x180:d=1.5:r=24','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]','-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',join(dir,'input.mp4')])
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const address=server.address();if(!address||typeof address==='string')throw Error('server');const url=`http://127.0.0.1:${address.port}`
 const frames=await extractClipFrames(url,[1.5]);assert.ok(Math.abs(frames.duration-3)<0.1);assert.ok(frames.detectedCuts.some(t=>Math.abs(t-1.5)<0.1));assert.ok(frames.frames.length>=3)
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:duration=1','-y',join(dir,'voice.wav')])
 await runMediaScript(finalCutScript,{sources:[url],narrationTracks:[{url:url+'/voice',start:1.5,end:3}],dialogue:[{start:0,end:1}],segments:[{source:0,sourceIn:0,duration:1.5},{source:0,sourceIn:1.5,duration:1.5}],upload:url+'/output'})
 const info=JSON.parse(execFileSync('ffprobe',['-v','quiet','-print_format','json','-show_format','-show_streams',join(dir,'output.mp4')],{encoding:'utf8'}));assert.ok(Math.abs(Number(info.format.duration)-3)<0.2);assert.equal(info.streams.find((s:{codec_type:string})=>s.codec_type==='video').width,1920)
 const pcm=execFileSync('ffmpeg',['-v','error','-i',join(dir,'output.mp4'),'-map','0:a','-f','f32le','-ac','1','-ar','8000','pipe:1']);const samples=new Float32Array(pcm.buffer,pcm.byteOffset,pcm.byteLength/4);const energy=(start:number,end:number)=>samples.slice(start*8000,end*8000).reduce((n,x)=>n+x*x,0);assert.ok(energy(1.6,2.4)>energy(0.2,1)*10,'voiceover audible only after requested offset');
 await assert.rejects(runMediaScript(finalCutScript,{sources:[url],narrationTracks:[{url:url+'/voice',start:1.5,end:3}],dialogue:[{start:1.5,end:2}],segments:[{source:0,sourceIn:0,duration:3}],upload:url+'/output'}),'narration may not overlap dialogue')
 console.log('Real ffmpeg: scene cut detected, start/middle/end frames extracted, two trimmed segments assembled into 1080p MP4 with audio.')
}finally{server.closeAllConnections();server.close();await rm(dir,{recursive:true,force:true})}
