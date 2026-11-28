export async function checkMedia(runId:string){
 'use workflow'
 await checkStep(runId)
}
async function checkStep(runId:string){
 'use step'
 const {runSupervisor}=await import('../lib/supervisor/runner')
 return runSupervisor(runId)
}
checkStep.maxRetries=0
