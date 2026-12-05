import {test} from 'node:test'
import assert from 'node:assert/strict'
import {estimate,generationInput,type ModelSpec} from '../lib/buzzy/contracts'
import {seal,unseal} from '../lib/buzzy/crypto'
const model:ModelSpec={id:'fixture',name:'Fixture model (not a Buzzy price)',kind:'clip',provider:'',maxAudios:0,maxVideos:0,maxRefs:2,maxPrompt:5000,resolutions:['720p'],aspectRatios:['16:9'],minDuration:4,maxDuration:8,durations:[4,6,8],prices:[{resolution:'720p',credits:5,per:'second'}]}
test('credit quotes enforce real catalog limits and never auto-retry clips',()=>{
 const input=generationInput.parse({projectId:crypto.randomUUID(),shotId:crypto.randomUUID(),model:'fixture',prompt:'A shot',resolution:'720p',aspectRatio:'16:9',duration:6})
 assert.equal(estimate(model,input),30)
 assert.throws(()=>estimate(model,{...input,duration:5}))
 assert.throws(()=>estimate(model,{...input,maxAttempts:2}))
 assert.throws(()=>estimate(model,{...input,resolution:'4k'}))
})
test('OAuth token encryption binds ciphertext to its owner',()=>{process.env.BUZZY_TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,17).toString('base64');const sealed=seal({access_token:'test-only-token'},'owner-a');assert.ok(!sealed.includes('test-only'));assert.deepEqual(unseal(sealed,'owner-a'),{access_token:'test-only-token'});assert.throws(()=>unseal(sealed,'owner-b'))})
