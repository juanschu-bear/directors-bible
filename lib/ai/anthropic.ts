import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import type {AIProvider,AIRequest} from './provider'
export const writingModel=()=>process.env.ANTHROPIC_WRITING_MODEL??'claude-sonnet-5-5'
export class AnthropicProvider implements AIProvider {
 constructor(private model=writingModel()){}
 async stream(request:AIRequest,onText:(text:string)=>void){
  const client=new Anthropic({maxRetries:2})
  const stream=client.messages.stream({model:this.model,max_tokens:request.maxTokens??16000,system:request.system,messages:[{role:'user',content:[...(request.images??[]).map(image=>({type:'image' as const,source:{type:'base64' as const,media_type:image.mime,data:image.base64}})),{type:'text',text:request.prompt}]}]},{signal:request.signal})
  stream.on('text',onText)
  const result=await stream.finalMessage()
  // A cut-off answer is an error, but what it cost is still handed on, so a failed try shows up in the costs.
  if(result.stop_reason==='max_tokens')throw Object.assign(new Error('model_output_truncated'),{usage:{input_tokens:result.usage.input_tokens,output_tokens:result.usage.output_tokens}})
  return {text:result.content.filter(x=>x.type==='text').map(x=>x.text).join(''),model:result.model,usage:{input_tokens:result.usage.input_tokens,output_tokens:result.usage.output_tokens}}
 }
}
