import 'server-only'
import {Sandbox} from '@vercel/sandbox'
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {framesScript} from './supervisor/frames-script'
export type ClipFrames={duration:number;detectedCuts:number[];motion:number[];frames:{time:number;base64:string;mime:'image/jpeg'}[]}
export async function runMediaScript(script:string,input:unknown,o:{vcpus?:2|4}={}):Promise<Buffer>{
 if(!process.env.VERCEL){
  const dir=await mkdtemp(join(tmpdir(),'directors-media-'))
  try{await writeFile(join(dir,'worker.cjs'),script);await writeFile(join(dir,'input.json'),JSON.stringify(input),{mode:0o600});await promisify(execFile)('node',['worker.cjs'],{cwd:dir,env:{...process.env,FFMPEG_PATH:process.env.FFMPEG_PATH??'ffmpeg'},timeout:240000,maxBuffer:1024*1024});return await readFile(join(dir,'result.json'))}finally{await rm(dir,{recursive:true,force:true})}
 }
 const sandbox=await Sandbox.create({image:'vercel/sandbox/node:22',timeout:300000,resources:{vcpus:o.vcpus??2}})
 try{
  const install=await sandbox.runCommand('npm',['install','--no-audit','--no-fund','ffmpeg-static@5.3.0']);if(install.exitCode!==0)throw new Error('ffmpeg_install_failed')
  await sandbox.writeFiles([{path:'worker.cjs',content:Buffer.from(script)},{path:'input.json',content:Buffer.from(JSON.stringify(input))}])
  const command=await sandbox.runCommand('node',['worker.cjs']);if(command.exitCode!==0)throw new Error('media_processing_failed')
  const result=await sandbox.readFileToBuffer({path:'result.json'});if(!result)throw new Error('media_output_missing');return result
 }finally{await sandbox.stop()}
}
export async function extractClipFrames(url:string,plannedCuts:number[]):Promise<ClipFrames>{return JSON.parse((await runMediaScript(framesScript,{url,plannedCuts})).toString())}
