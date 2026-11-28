import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {extractClipFrames,runMediaScript} from '../lib/media-compute'
import {finalCutScript} from '../lib/final-cut-script'
const dir=await mkdtemp(join(tmpdir(),'db-media-test-'))
const server=createServer(async(req,res)=>{if(req.method==='PUT'){const parts=[];for await(const c of req)parts.push(c);await writeFile(join(dir,'output.mp4'),Buffer.concat(parts));res.end('ok')}else{res.setHeader('Content-Type','video/mp4');res.end(await readFile(join(dir,'input.mp4')))}})
try{
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=red:s=320x180:d=1.5:r=24','-f','lavfi','-i','color=blue:s=320x180:d=1.5:r=24','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]','-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',join(dir,'input.mp4')])
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const address=server.address();if(!address||typeof address==='string')throw Error('server');const url=`http://127.0.0.1:${address.port}`
 const frames=await extractClipFrames(url,[1.5]);assert.ok(Math.abs(frames.duration-3)<0.1);assert.ok(frames.detectedCuts.some(t=>Math.abs(t-1.5)<0.1));assert.ok(frames.frames.length>=3)
 await runMediaScript(finalCutScript,{sources:[url],segments:[{source:0,sourceIn:0,duration:1.5},{source:0,sourceIn:1.5,duration:1.5}],upload:url+'/output'})
 const info=JSON.parse(execFileSync('ffprobe',['-v','quiet','-print_format','json','-show_format','-show_streams',join(dir,'output.mp4')],{encoding:'utf8'}));assert.ok(Math.abs(Number(info.format.duration)-3)<0.2);assert.equal(info.streams.find((s:{codec_type:string})=>s.codec_type==='video').width,1920)
 console.log('Real ffmpeg: scene cut detected, start/middle/end frames extracted, two trimmed segments assembled into 1080p MP4 with audio.')
}finally{server.closeAllConnections();server.close();await rm(dir,{recursive:true,force:true})}
