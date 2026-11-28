export async function assembleFilm(id:string){
 'use workflow'
 await render(id)}
async function render(id:string){
 'use step'
 await (await import('../lib/final-cut')).renderFinalCut(id)}
render.maxRetries=0
