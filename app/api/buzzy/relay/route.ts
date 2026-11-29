import {processRelay} from '@/lib/buzzy/relay'
export const maxDuration=180
// This endpoint authenticates a short-lived, exact-call capability, never browser cookies.
export async function POST(request:Request){
 try{
  const bearer=request.headers.get('authorization');if(!bearer?.startsWith('Bearer '))return Response.json({error:'unauthorized'},{status:401})
  const raw=await request.text();if(raw.length>256*1024)return Response.json({error:'request_too_large'},{status:413})
  const result=await processRelay(bearer.slice(7),JSON.parse(raw),request.headers.get('mcp-protocol-version'))
  return result===null?new Response(null,{status:202}):Response.json(result,{headers:{'Cache-Control':'no-store'}})
 }catch{return Response.json({error:'relay_request_rejected'},{status:400})}
}
export function GET(){return new Response(null,{status:405,headers:{Allow:'POST'}})}
