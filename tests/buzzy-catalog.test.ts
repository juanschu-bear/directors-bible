import test from 'node:test'
import assert from 'node:assert/strict'
import raw from './fixtures/buzzy-models-recording.json'
import {normalizeCatalog} from '../lib/buzzy/catalog-adapter'
import {estimate} from '../lib/buzzy/contracts'
test('live Buzzy catalog preserves limits and quotes 0 without a price',()=>{
 const models=normalizeCatalog(raw)
 assert.equal(models.filter(m=>m.kind!=='voice').length,29);assert.ok(models.some(m=>m.id==='eleven_v4'&&m.kind==='voice'))
 const m=models.find(m=>m.id==='gpt-image-2')!
 assert.ok(m);assert.deepEqual(m.prices,[])
 assert.equal(estimate(m,{projectId:'p',shotId:'s',model:m.id,prompt:'A blue square',resolution:m.resolutions[0],aspectRatio:m.aspectRatios[0],audio:[],references:[],maxAttempts:1}),0)
 assert.equal(models.find(m=>m.id==='Seedance 2.5')!.durations,undefined)
 assert.equal(models.find(m=>m.id==='Seedance 2.5')!.maxPrompt,8192)
 assert.equal(models.some(m=>m.id==='suno'),false)
})
