'use server'
import {z} from 'zod'
import {requireUser} from './auth'
import {adminClient} from './supabase/admin'
import {saveAccount} from './elevenlabs/account'
export async function connectElevenLabs(input:{apiKey:string}){const {userId}=await requireUser();return saveAccount(userId,z.string().trim().min(8).max(512).parse(input.apiKey))}
export async function disconnectElevenLabs(){const {userId}=await requireUser();const {error}=await adminClient().from('elevenlabs_connections').delete().eq('user_id',userId);if(error)throw error;return {connected:false,keyHint:null}}
export async function voiceAccount(){const {userId}=await requireUser();const {data,error}=await adminClient().from('elevenlabs_connections').select('key_hint').eq('user_id',userId).maybeSingle();if(error)throw error;return {connected:!!data,keyHint:data?.key_hint??null}}

export async function voiceLibrary(input:import('./elevenlabs/library-contracts').LibraryFilters){
 const {userId}=await requireUser(),client=await (await import('./elevenlabs/account')).accountClient(userId)
 return client.library(input,async cost=>{const {data,error}=await adminClient().rpc('consume_voice_library',{p_user:userId,p_cost:cost});const {ElevenError}=await import('./elevenlabs/client');if(error)throw new ElevenError('elevenlabs_failed',500);if(!data)throw new ElevenError('elevenlabs_rate_limited',429)})
}
export async function addLibraryVoice(input:{publicOwnerId:string;voiceId:string;name:string}){const {userId}=await requireUser();return (await (await import('./elevenlabs/account')).accountClient(userId)).addLibraryVoice(input)}
