import {z} from 'zod'
export type ElevenCode='elevenlabs_not_connected'|'elevenlabs_key_invalid'|'elevenlabs_quota'|'elevenlabs_voice_unavailable'|'elevenlabs_failed'
export class ElevenError extends Error{constructor(public code:ElevenCode,public status=400){super(code);this.name='ElevenError'}}
export class ElevenClient{
 constructor(private key:string,private transport:typeof fetch=fetch){}
 private async request(path:string,init:RequestInit={}){
  let r:Response
  try{r=await this.transport('https://api.elevenlabs.io'+path,{...init,headers:{'xi-api-key':this.key,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(120000)})}catch{throw new ElevenError('elevenlabs_failed',502)}
  if(!r.ok){let code='';try{const b=await r.json();code=String(b?.detail?.status??b?.detail?.code??'')}catch{}
   throw new ElevenError(r.status===401?'elevenlabs_key_invalid':r.status===402||/quota|payment|insufficient_credits/.test(code)?'elevenlabs_quota':r.status===404||/voice_not_found|voice_unavailable|voice.*not.*allowed|model.*not.*allowed/.test(code)?'elevenlabs_voice_unavailable':'elevenlabs_failed',r.status)
  }return r
 }
 async validate(){await this.page(new URLSearchParams({page_size:'1'}))}
 private async page(params:URLSearchParams){try{return z.object({voices:z.array(z.object({voice_id:z.string(),name:z.string(),category:z.string().nullable().optional(),description:z.string().nullable().optional(),preview_url:z.string().nullable().optional(),labels:z.record(z.string(),z.unknown()).nullable().optional()})),has_more:z.boolean(),next_page_token:z.string().nullable().optional()}).parse(await (await this.request('/v2/voices?'+params)).json())}catch(e){if(e instanceof ElevenError)throw e;throw new ElevenError('elevenlabs_failed',502)}}
 async voices(search?:string){const voices=[],seen=new Set<string>();let token:string|undefined
  do{const params=new URLSearchParams({page_size:'100'});if(search)params.set('search',search);if(token)params.set('next_page_token',token);const p=await this.page(params);voices.push(...p.voices.map(v=>({voiceId:v.voice_id,name:v.name,category:v.category??null,description:v.description??'',previewUrl:v.preview_url??null,labels:v.labels??{}})));if(!p.has_more)break;if(!p.next_page_token||seen.has(p.next_page_token))throw new ElevenError('elevenlabs_failed',502);seen.add(p.next_page_token);token=p.next_page_token}while(true)
  return voices
 }
 /** Writes down what is said in a stored audio or video file, word by word with times and speakers. Follows the official speech-to-text reference: multipart form, the file given by its URL. */
 async transcribe(url:string,model='scribe_v2',timeout=240000){
  const send=async(field:string)=>{const form=new FormData();form.set('model_id',model);form.set(field,url);form.set('diarize','true');form.set('timestamps_granularity','word');form.set('tag_audio_events','true')
   let r:Response
   try{r=await this.transport('https://api.elevenlabs.io/v1/speech-to-text',{method:'POST',headers:{'xi-api-key':this.key},body:form,redirect:'error',signal:AbortSignal.timeout(timeout)})}catch{throw new ElevenError('elevenlabs_failed',502)}
   return r}
  let r=await send('source_url');if(r.status===422||r.status===400)r=await send('cloud_storage_url')
  if(!r.ok)throw new ElevenError(r.status===401?'elevenlabs_key_invalid':r.status===402?'elevenlabs_quota':'elevenlabs_failed',r.status)
  const out=z.object({language_code:z.string().nullable().optional(),text:z.string().default(''),words:z.array(z.object({text:z.string(),start:z.number().nullable().optional(),end:z.number().nullable().optional(),type:z.string().nullable().optional(),speaker_id:z.string().nullable().optional()})).default([])}).safeParse(await r.json())
  if(!out.success)throw new ElevenError('elevenlabs_failed',502);return out.data
 }
 /** The models of this account that can speak text, as the account itself lists them. */
 async models(){const r=await this.request('/v1/models');const list=z.array(z.object({model_id:z.string(),name:z.string(),can_do_text_to_speech:z.boolean().nullable().optional(),maximum_text_length_per_request:z.number().nullable().optional()})).safeParse(await r.json());if(!list.success)throw new ElevenError('elevenlabs_failed',502);return list.data.filter(m=>m.can_do_text_to_speech!==false).map(m=>({id:m.model_id,name:m.name,limit:m.maximum_text_length_per_request??null}))}
 async speak(voiceId:string,text:string,model='eleven_v4'){const r=await this.request('/v1/text-to-speech/'+encodeURIComponent(voiceId)+'?output_format=mp3_44100_128',{method:'POST',body:JSON.stringify({text,model_id:model})});if(!r.headers.get('content-type')?.startsWith('audio/'))throw new ElevenError('elevenlabs_failed',502);const reader=r.body?.getReader();if(!reader)throw new ElevenError('elevenlabs_failed',502);const chunks:Uint8Array[]=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>30*1024*1024){await reader.cancel();throw new ElevenError('elevenlabs_failed',502)}chunks.push(value)}if(!size)throw new ElevenError('elevenlabs_failed',502);return Buffer.concat(chunks)}
}
