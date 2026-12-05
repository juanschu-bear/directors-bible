/** The run in one go: every writing step from the idea to the shot plan, each as its own durable step, so nothing depends on an open browser. */
export async function developIdea(chainId:string){
 'use workflow'
 try{
  for(let stage=1;stage<=8;stage++){if(await step(chainId,stage)!=='next')return}
  await finish(chainId)
 }catch{await fail(chainId)}
}
async function step(id:string,stage:number){
 'use step'
 return (await import('../lib/idea-chain-run')).runChainStep(id,stage)}
// A step that was cut off is not written twice on its own: the surface offers "continue", which takes up at the open step.
step.maxRetries=0
async function finish(id:string){
 'use step'
 await (await import('../lib/idea-chain-run')).finishChain(id)}
async function fail(id:string){
 'use step'
 await (await import('../lib/idea-chain-run')).failChain(id)}
