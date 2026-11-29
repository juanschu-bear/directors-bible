import {test} from 'node:test'
import assert from 'node:assert/strict'
import {normalizeTask,generationInput,modelSpec,estimate} from '../lib/buzzy/contracts'
import {blockPlan} from '../lib/video-plan'
test('audio task normalization preserves audio type and measured credits',()=>{
 for(const [ext,mime] of [['mp3','audio/mpeg'],['wav','audio/wav'],['m4a','audio/mp4']]){
 const t=normalizeTask({task_id:'voice',state:'TASK_STATE_SUCCEEDED',resources:[{url:`https://res-prod.buzzy.now/file.${ext}`,media_type:'audio'}],credits:7})
 assert.equal(t.content_type,mime);assert.equal(t.credits,7)
 }
})
test('audio limits enforced before generation',()=>{
 const m=modelSpec.parse({id:'v',name:'v',kind:'clip',maxRefs:0,maxPrompt:500,maxAudios:1,resolutions:['720p'],aspectRatios:['16:9'],minDuration:1,maxDuration:10,prices:[]})
 const p=generationInput.parse({projectId:crypto.randomUUID(),shotId:crypto.randomUUID(),model:'v',prompt:'x',resolution:'720p',aspectRatio:'16:9',duration:4,audio:['one','two']})
 assert.throws(()=>estimate(m,p),/model_takes_no_audio/)
})
test('dialogue prompt asks for lip sync; closing voiceover is excluded',()=>{
 const shot={id:'s',no:9,dur:3,desc:'Woman',action:'Speaks',size:'Close',angle:'Eye',move:'Still',vo:'Hello',hasAudio:true}
 assert.match(blockPlan([shot],'timestamped').prompt,/synchronized lips/)
 assert.doesNotMatch(blockPlan([{...shot,no:31}],'timestamped').prompt,/Spoken line in this part/)
})
import {normalizeVoices,voiceText} from '../lib/buzzy/voice-contracts'
test('real voice_list envelope and optional labels are normalized',()=>{
 assert.deepEqual(normalizeVoices({voice_list:[{voice_id:'v',name:'Voice',preview_url:'https://example.com/v.mp3'}],total:1}),[{voiceId:'v',name:'Voice',previewUrl:'https://example.com/v.mp3',description:'',labels:{}}])
 assert.equal(voiceText('Optional closing voiceover: “Welcome home.”'),'Welcome home.')
})
