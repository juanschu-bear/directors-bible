import {AnthropicProvider} from '../lib/ai/anthropic'
import sharp from 'sharp'
import {writeFile} from 'node:fs/promises'
const image=await sharp({create:{width:128,height:128,channels:3,background:'#52789a'}}).png().toBuffer()
const request={system:'Return only JSON {"verdict":"pass|fix","checks":[{"ruleId":"composition","result":"pass|fail|unclear","note":"reason"}],"promptFix":"one sentence"}. Do not guess unseen content.',prompt:'Check this synthetic image. The required shot is an eye-level close-up of a chair. If the requested object is not visible, say unclear and verdict fix.',images:[{base64:image.toString('base64'),mime:'image/png' as const}],maxTokens:1000}
const result=await new AnthropicProvider(process.env.ANTHROPIC_SUPERVISOR_MODEL).stream(request,()=>{})
JSON.parse(result.text.replace(/^```(?:json)?\s*|\s*```$/g,''))
await writeFile('tests/fixtures/supervisor-recording.json',JSON.stringify({recordedAt:new Date().toISOString(),source:'Live Anthropic vision call with synthetic solid-color image; no user media',request,result},null,2)+'\n')
console.log('Recorded live vision fixture:',result.model,result.usage)
