import 'server-only'
import {adminClient} from '../supabase/admin'
import {seal,unseal} from '../buzzy/crypto'
import {ElevenClient,ElevenError} from './client'
export async function accountClient(userId:string){const {data,error}=await adminClient().from('elevenlabs_connections').select('key_ciphertext').eq('user_id',userId).maybeSingle();if(error)throw new ElevenError('elevenlabs_failed',500);if(!data)throw new ElevenError('elevenlabs_not_connected');return new ElevenClient(unseal<string>(data.key_ciphertext,'elevenlabs:'+userId))}
export async function saveAccount(userId:string,key:string,client=new ElevenClient(key)){await client.validate();const {error}=await adminClient().from('elevenlabs_connections').upsert({user_id:userId,key_ciphertext:seal(key,'elevenlabs:'+userId),key_hint:key.slice(-4),updated_at:new Date().toISOString()});if(error)throw new ElevenError('elevenlabs_failed',500);return {connected:true,keyHint:key.slice(-4)}}
