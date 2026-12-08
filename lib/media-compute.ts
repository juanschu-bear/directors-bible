import 'server-only'
import {Sandbox} from '@vercel/sandbox'
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {framesScript} from './supervisor/frames-script'
export type ClipFrames={duration:number;detectedCuts:number[];motion:number[];frames:{time:number;base64:string;mime:'image/jpeg'}[]}
/** Splits a stream of text chunks into whole lines; a line that a chunk cuts in two waits for the rest. */
function lineSplitter(onLine:(line:string)=>void){let rest='';return{push(chunk:string){rest+=chunk;let i;while((i=rest.indexOf('\n'))>=0){const line=rest.slice(0,i);rest=rest.slice(i+1);if(line)onLine(line)}},end(){if(rest)onLine(rest);rest=''}}}
// A package installs only what it carries itself: the cutting-out runtime would otherwise fetch graphics-card libraries nobody uses here.
const INSTALL_ENV={ONNXRUNTIME_NODE_INSTALL:'skip'}
/**
 * Runs a media script in isolated compute and gives back its result file. With onLine, every line the script prints is handed over
 * the moment it is printed, so a long render can report each step while it works (the sandbox streams the output of a detached command).
 * packages: more npm packages the script needs (installed only for this run); files: more files it finds next to itself.
 */
export async function runMediaScript(script:string,input:unknown,o:{vcpus?:2|4;onLine?:(line:string)=>void;timeout?:number;packages?:string[];files?:{path:string;content:Buffer}[]}={}):Promise<Buffer>{
 if(!process.env.VERCEL){
  const dir=await mkdtemp(join(tmpdir(),'directors-media-'))
  try{
   await writeFile(join(dir,'worker.cjs'),script);await writeFile(join(dir,'input.json'),JSON.stringify(input),{mode:0o600})
   for(const f of o.files??[])await writeFile(join(dir,f.path),f.content)
   // On a laptop the packages come from MEDIA_NODE_PATH when it is set (installed once), otherwise they are installed for this run.
   if(o.packages?.length&&!process.env.MEDIA_NODE_PATH)await new Promise<void>((resolve,reject)=>{const c=spawn('npm',['install','--no-audit','--no-fund',...o.packages!],{cwd:dir,env:{...process.env,...INSTALL_ENV},stdio:'ignore'});c.on('error',reject);c.on('close',(code)=>code===0?resolve():reject(new Error('package_install_failed')))})
   await new Promise<void>((resolve,reject)=>{
    const child=spawn(process.execPath,[join(dir,'worker.cjs')],{cwd:dir,env:{...process.env,FFMPEG_PATH:process.env.FFMPEG_PATH??'ffmpeg',...(process.env.MEDIA_NODE_PATH?{NODE_PATH:process.env.MEDIA_NODE_PATH}:{})}})
    const lines=lineSplitter((l)=>o.onLine?.(l)),timer=setTimeout(()=>child.kill('SIGKILL'),o.timeout??240000)
    let err='';child.stdout.setEncoding('utf8');child.stdout.on('data',(c:string)=>lines.push(c));child.stderr.setEncoding('utf8');child.stderr.on('data',(c:string)=>{err=(err+c).slice(-4000)})
    child.on('error',reject);child.on('close',(code)=>{clearTimeout(timer);lines.end();if(code===0)resolve();else{console.error('media script failed',err);reject(new Error('media_processing_failed'))}})
   })
   return await readFile(join(dir,'result.json'))
  }finally{await rm(dir,{recursive:true,force:true})}
 }
 // A render with its look and finish can take longer than the default 5 minutes; the sandbox is billed only for the time it runs.
 const sandbox=await Sandbox.create({image:'vercel/sandbox/node:22',timeout:o.timeout??300000,resources:{vcpus:o.vcpus??2}})
 try{
  const install=await sandbox.runCommand({cmd:'npm',args:['install','--no-audit','--no-fund','ffmpeg-static@5.3.0',...(o.packages??[])],env:INSTALL_ENV});if(install.exitCode!==0)throw new Error('ffmpeg_install_failed')
  await sandbox.writeFiles([{path:'worker.cjs',content:Buffer.from(script)},{path:'input.json',content:Buffer.from(JSON.stringify(input))},...(o.files??[]).map((f)=>({path:f.path,content:f.content}))])
  if(o.onLine){
   const command=await sandbox.runCommand({cmd:'node',args:['worker.cjs'],detached:true})
   const lines=lineSplitter(o.onLine)
   for await(const log of command.logs())if(log.stream==='stdout')lines.push(log.data)
   lines.end()
   if((await command.wait()).exitCode!==0)throw new Error('media_processing_failed')
  }else{const command=await sandbox.runCommand('node',['worker.cjs']);if(command.exitCode!==0)throw new Error('media_processing_failed')}
  const result=await sandbox.readFileToBuffer({path:'result.json'});if(!result)throw new Error('media_output_missing');return result
 }finally{await sandbox.stop()}
}
export async function extractClipFrames(url:string,plannedCuts:number[]):Promise<ClipFrames>{return JSON.parse((await runMediaScript(framesScript,{url,plannedCuts})).toString())}
