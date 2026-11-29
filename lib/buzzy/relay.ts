import 'server-only'
import {createHash,randomBytes} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import {adminClient} from '../supabase/admin'
import {accessToken,appOrigin,resource} from './oauth'
import {seal,unseal} from './crypto'
import type {BuzzyProvider} from './contracts'
import type {Database,Json} from '../supabase/database.types'
type Relay=Database['public']['Tables']['buzzy_relay_calls']['Row']
export type RpcMessage={jsonrpc:'2.0';id?:string|number|null;method:string;params?:Record<string,unknown>}
type RpcResponse={jsonrpc?:string;id?:unknown;result?:Record<string,unknown>;error?:unknown}
export type RelayTransport=(relay:Relay,message:RpcMessage,protocol?:string|null)=>Promise<RpcResponse|null>
export async function createRelay(userId:string,tool:Parameters<BuzzyProvider['call']>[0],input:Record<string,unknown>){
 const token=randomBytes(32).toString('base64url'),db=adminClient()
 const {data,error}=await db.from('buzzy_relay_calls').insert({user_id:userId,token_hash:createHash('sha256').update(token).digest('hex'),tool,expected_input:input as Json}).select('id').single();if(error)throw error
 const base=process.env.BUZZY_RELAY_ORIGIN||appOrigin(),url=new URL('/api/buzzy/relay',base)
 if(process.env.VERCEL&&process.env.VERCEL_AUTOMATION_BYPASS_SECRET)url.searchParams.set('x-vercel-protection-bypass',process.env.VERCEL_AUTOMATION_BYPASS_SECRET)
 if(url.protocol!=='https:'&&url.hostname!=='localhost')throw new Error('relay_requires_https')
 return {id:data.id,token,url:url.toString()}
}
async function upstream(relay:Relay,message:RpcMessage,protocol?:string|null):Promise<RpcResponse|null>{
 const token=await accessToken(relay.user_id),headers:Record<string,string>={Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json, text/event-stream'}
 if(protocol)headers['MCP-Protocol-Version']=protocol
 if(relay.session_ciphertext)headers['Mcp-Session-Id']=unseal<string>(relay.session_ciphertext,relay.user_id)
 const r=await fetch(resource,{method:'POST',headers,body:JSON.stringify(message),redirect:'error',signal:AbortSignal.timeout(120000)})
 if(!r.ok)throw new Error('buzzy_upstream_failed')
 const session=r.headers.get('mcp-session-id');if(session){const {error}=await adminClient().from('buzzy_relay_calls').update({session_ciphertext:seal(session,relay.user_id)}).eq('id',relay.id);if(error)throw error}
 if(r.status===202||r.status===204)return null
 const text=await r.text();if(text.length>16*1024*1024)throw new Error('buzzy_response_too_large')
 if(r.headers.get('content-type')?.includes('text/event-stream')){
  for(const event of text.split(/\r?\n\r?\n/)){const payload=event.split(/\r?\n/).filter(s=>s.startsWith('data:')).map(s=>s.slice(5).trimStart()).join('\n');if(!payload)continue;const result=JSON.parse(payload);if(result.id===message.id&&(result.result||result.error))return result}
  throw new Error('buzzy_response_missing')
 }
 return JSON.parse(text)
}
const requestSchema=z.object({jsonrpc:z.literal('2.0'),id:z.union([z.string(),z.number(),z.null()]).optional(),method:z.string(),params:z.record(z.string(),z.unknown()).optional()})
export async function processRelay(token:string,raw:unknown,protocol?:string|null,transport:RelayTransport=upstream){
 const message=requestSchema.parse(raw),db=adminClient()
 if(token.length<32||token.length>100)throw new Error('invalid_relay_token')
 const {data:relay,error}=await db.from('buzzy_relay_calls').select('*').eq('token_hash',createHash('sha256').update(token).digest('hex')).gt('expires_at',new Date().toISOString()).single();if(error)throw new Error('invalid_relay_token')
 const fail=(text:string)=>({jsonrpc:'2.0',id:message.id??null,error:{code:-32602,message:text}})
 if(message.method==='ping')return {jsonrpc:'2.0',id:message.id,result:{}}
 if(message.method==='notifications/initialized'){await transport(relay,message,protocol);return null}
 if(message.method==='initialize'){
  const result=await transport(relay,message,protocol);if(result?.result)result.result.capabilities={tools:{listChanged:false}};return result
 }
 if(message.method==='tools/list'){
  const result=await transport(relay,message,protocol)
  if(result?.result&&Array.isArray(result.result.tools))result.result.tools=result.result.tools.filter(t=>t&&typeof t==='object'&&'name' in t&&t.name===relay.tool)
  return result
 }
 if(message.method!=='tools/call')return fail('Only the authorized tool is available')
 if(message.params?.name!==relay.tool||!isDeepStrictEqual(message.params?.arguments??{},relay.expected_input))return fail('Arguments must match the confirmed request exactly')
 if(relay.status==='complete')return {...relay.response as object,id:message.id}
 if(relay.status!=='ready')return fail('Execution already claimed; do not submit again')
 const {data:claimed,error:ce}=await db.from('buzzy_relay_calls').update({status:'executing'}).eq('id',relay.id).eq('status','ready').select('id').maybeSingle();if(ce)throw ce
 if(!claimed)return fail('Execution already claimed; do not submit again')
 try{
  const result=await transport(relay,message,protocol);if(!result)throw new Error('missing_tool_response')
  const {error}=await db.from('buzzy_relay_calls').update({status:'complete',response:result as Json}).eq('id',relay.id);if(error)throw error
  return {...result,id:message.id}
 }catch{await db.from('buzzy_relay_calls').update({status:'uncertain'}).eq('id',relay.id);return fail('Upstream outcome uncertain; automatic resubmission blocked')}
}
