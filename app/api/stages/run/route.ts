import {runStage,stageRequest} from '@/lib/stages'
import {requireUser} from '@/lib/auth'
import {apiError} from '@/lib/http'
export const maxDuration=300
export async function POST(request:Request){
 try{
  await requireUser()
  if(request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'invalid_origin'},{status:403})
  const input=stageRequest.parse(await request.json()),encoder=new TextEncoder()
  const stream=new ReadableStream({async start(controller){
   let open=true
   const send=(event:object)=>{if(open)try{controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))}catch{open=false}}
   try{await runStage(input,send)}catch(error){const message=error instanceof Error?error.message:'';send({type:'error',code:message.startsWith('missing_placeholder:')?'missing_placeholder':message==='approve_upstream_stages_first'?message:'stage_failed',...(message.startsWith('missing_placeholder:')?{placeholder:message.slice(20)}:{})})}finally{if(open)controller.close()}
  }})
  return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'private, no-store','X-Accel-Buffering':'no'}})
 }catch(error){return apiError(error)}
}
