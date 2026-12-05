import {accessToken,resource} from '../lib/buzzy/oauth'
import {writeFile} from 'node:fs/promises'
const userId=process.env.IMPORT_USER_ID!;const token=await accessToken(userId);let session:string|null=null
async function rpc(message:unknown){const response=await fetch(resource,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json, text/event-stream',...(session?{'Mcp-Session-Id':session}:{})},body:JSON.stringify(message)});if(!response.ok)throw Error('Buzzy read failed '+response.status);session=response.headers.get('mcp-session-id')??session;if(response.status===202)return null;const text=await response.text();if(response.headers.get('content-type')?.includes('text/event-stream')){for(const line of text.split('\n'))if(line.startsWith('data:')){const value=JSON.parse(line.slice(5));if(value.result||value.error)return value}}return JSON.parse(text)}
const init=await rpc({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'directors-bible-inspection',version:'1.0.0'}}});if(init.error)throw Error('Initialize rejected')
await rpc({jsonrpc:'2.0',method:'notifications/initialized'})
const result=await rpc({jsonrpc:'2.0',id:2,method:'tools/list',params:{}});if(result.error)throw Error('Tools list rejected')
const allow=['list_model','upload_file','generate_image','generate_video','get_task','list_voices','generate_audio'];const tools=result.result.tools.filter((t:{name:string})=>allow.includes(t.name))
await writeFile('.env.buzzy-tools.json',JSON.stringify(tools,null,2),{mode:0o600})
for(const tool of tools)console.log(JSON.stringify({name:tool.name,inputSchema:tool.inputSchema}))
