import {sleep} from 'workflow'
export async function produceMedia(jobId:string){
 'use workflow'
 try{
  for(let attempt=0;attempt<3;attempt++){
   if(await submit(jobId)!=='polling')return
   let finished=false
   for(let n=0;n<240;n++){const result=await poll(jobId);if(result.done){finished=true;break}await sleep('30 seconds')}
   if(!finished){await fail(jobId);return}
   if(!await check(jobId))return
  }
 }catch{await fail(jobId)}
}
async function submit(id:string){
 'use step'
 return (await import('../lib/buzzy/runner')).submitJob(id)}
submit.maxRetries=0
async function poll(id:string){
 'use step'
 return (await import('../lib/buzzy/runner')).pollJob(id)}
poll.maxRetries=2
async function check(id:string){
 'use step'
 return (await import('../lib/buzzy/runner')).checkJob(id)}
check.maxRetries=0
async function fail(id:string){
 'use step'
 await (await import('../lib/buzzy/runner')).failJob(id)}
