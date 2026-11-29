'use server'
import {z} from 'zod'
import {requireUser} from './auth'
import {adminClient} from './supabase/admin'
import {saveAccount} from './elevenlabs/account'
export async function connectElevenLabs(input:{apiKey:string}){const {userId}=await requireUser();return saveAccount(userId,z.string().trim().min(8).max(512).parse(input.apiKey))}
export async function disconnectElevenLabs(){const {userId}=await requireUser();const {error}=await adminClient().from('elevenlabs_connections').delete().eq('user_id',userId);if(error)throw error;return {connected:false,keyHint:null}}
export async function voiceAccount(){const {userId}=await requireUser();const {data,error}=await adminClient().from('elevenlabs_connections').select('key_hint').eq('user_id',userId).maybeSingle();if(error)throw error;return {connected:!!data,keyHint:data?.key_hint??null}}
