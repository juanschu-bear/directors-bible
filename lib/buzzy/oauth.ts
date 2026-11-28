import 'server-only'
import {randomBytes,createHash} from 'node:crypto'
import {z} from 'zod'
import {adminClient} from '../supabase/admin'
import {seal,unseal} from './crypto'
export const resource='https://mcp.buzzy.now/mcp',issuer='https://api.buzzy.now'
export function appOrigin(){const value=process.env.APP_URL||(process.env.VERCEL_URL?`https://${process.env.VERCEL_URL}`:'http://localhost:3000');const u=new URL(value);if(u.protocol!=='https:'&&u.hostname!=='localhost')throw new Error('invalid_app_url');return u.origin}
const tokenSchema=z.object({access_token:z.string().min(1),refresh_token:z.string().optional(),expires_in:z.number().positive().default(3600),token_type:z.string().refine(s=>s.toLowerCase()==='bearer')})
type Tokens=z.infer<typeof tokenSchema>
export async function discover(){
 const r=await fetch('https://mcp.buzzy.now/.well-known/oauth-protected-resource/mcp',{cache:'no-store'});if(!r.ok)throw new Error('buzzy_metadata_unavailable');const resourceMetadata=await r.json()
 if(resourceMetadata.resource!==resource||!resourceMetadata.authorization_servers?.includes(issuer))throw new Error('unexpected_buzzy_issuer')
 const a=await fetch(issuer+'/.well-known/oauth-authorization-server',{cache:'no-store'});if(!a.ok)throw new Error('buzzy_metadata_unavailable');const m=await a.json()
 if(m.issuer!==issuer||!m.code_challenge_methods_supported?.includes('S256'))throw new Error('pkce_unavailable')
 for(const field of ['authorization_endpoint','token_endpoint','registration_endpoint'])if(m[field]){const url=new URL(m[field]);if(url.protocol!=='https:'||!['api.buzzy.now','www.buzzy.now'].includes(url.hostname))throw new Error('unexpected_oauth_endpoint')}
 return m
}
export async function beginConnection(userId:string,origin=appOrigin()){
 const allowed=new Set([appOrigin(),...(process.env.VERCEL_BRANCH_URL?[`https://${process.env.VERCEL_BRANCH_URL}`]:[]),'http://localhost:3000']);if(!allowed.has(origin))throw new Error('unregistered_app_origin')
 const m=await discover(),redirect=origin+'/api/buzzy/callback';let clientId:string
 if(m.registration_endpoint){const r=await fetch(m.registration_endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_name:'Directors Bible',redirect_uris:[redirect],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'})});if(!r.ok)throw new Error('registration_failed');clientId=z.string().parse((await r.json()).client_id)}
 else if(m.client_id_metadata_document_supported)clientId=appOrigin()+'/api/buzzy/client'
 else throw new Error('client_registration_unavailable')
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url'),hash=(s:string)=>createHash('sha256').update(s).digest('base64url')
 const {error}=await adminClient().from('buzzy_oauth_states').insert({state_hash:hash(state),user_id:userId,encrypted_verifier:seal(verifier,userId),client_id:clientId,redirect_uri:redirect,expires_at:new Date(Date.now()+600000).toISOString()});if(error)throw error
 const url=new URL(m.authorization_endpoint);url.search=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:redirect,state,code_challenge:hash(verifier),code_challenge_method:'S256',resource,scope:'mcp'}).toString();return url.toString()
}
export async function completeConnection(userId:string,url:URL){
 const state=z.string().min(20).parse(url.searchParams.get('state')),code=z.string().min(1).parse(url.searchParams.get('code'))
 if(url.searchParams.get('iss')!==issuer)throw new Error('issuer_mismatch')
 const db=adminClient(),{data:s,error}=await db.from('buzzy_oauth_states').delete().eq('state_hash',createHash('sha256').update(state).digest('base64url')).eq('user_id',userId).gt('expires_at',new Date().toISOString()).select().single();if(error)throw new Error('invalid_oauth_state')
 const m=await discover(),r=await fetch(m.token_endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,client_id:s.client_id,redirect_uri:s.redirect_uri,code_verifier:unseal<string>(s.encrypted_verifier,userId),resource})});if(!r.ok)throw new Error('token_exchange_failed')
 const tokens=tokenSchema.parse(await r.json());const saved=await db.from('buzzy_connections').upsert({user_id:userId,client_id:s.client_id,encrypted_tokens:seal(tokens,userId),expires_at:new Date(Date.now()+tokens.expires_in*1000).toISOString(),status:'connected',refresh_lock:null,updated_at:new Date().toISOString()});if(saved.error)throw saved.error
}
export async function accessToken(userId:string){
 const db=adminClient(),{data:c,error}=await db.from('buzzy_connections').select('*').eq('user_id',userId).single();if(error||c.status!=='connected')throw new Error('buzzy_reconnect')
 const tokens=unseal<Tokens>(c.encrypted_tokens,userId)
 if(new Date(c.expires_at).getTime()>Date.now()+60000)return tokens.access_token
 const {data:locked}=await db.from('buzzy_connections').update({refresh_lock:new Date(Date.now()+60000).toISOString()}).eq('user_id',userId).eq('expires_at',c.expires_at).or(`refresh_lock.is.null,refresh_lock.lt.${new Date().toISOString()}`).select('user_id').maybeSingle();if(!locked)throw new Error('buzzy_refresh_busy')
 try{
  if(!tokens.refresh_token)throw new Error('refresh_missing')
  const m=await discover(),r=await fetch(m.token_endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:tokens.refresh_token,client_id:c.client_id,resource})});if(!r.ok)throw new Error('refresh_failed')
  const next=tokenSchema.parse(await r.json());next.refresh_token??=tokens.refresh_token
  const {error}=await db.from('buzzy_connections').update({encrypted_tokens:seal(next,userId),expires_at:new Date(Date.now()+next.expires_in*1000).toISOString(),refresh_lock:null,updated_at:new Date().toISOString()}).eq('user_id',userId).eq('status','connected');if(error)throw error;return next.access_token
 }catch{await db.from('buzzy_connections').update({status:'reconnect',refresh_lock:null}).eq('user_id',userId);throw new Error('buzzy_reconnect')}
}
