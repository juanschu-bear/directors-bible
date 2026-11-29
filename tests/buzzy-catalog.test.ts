import test from 'node:test'
import assert from 'node:assert/strict'
import raw from './fixtures/buzzy-models-recording.json'
import {normalizeCatalog} from '../lib/buzzy/catalog-adapter'
import {estimate} from '../lib/buzzy/contracts'
test('live Buzzy catalog preserves limits and blocks missing prices',()=>{
 const models=normalizeCatalog(raw)
 assert.equal(models.length,29)
 const m=models.find(m=>m.id==='gpt-image-2')!
 assert.ok(m);assert.deepEqual(m.prices,[])
 assert.throws(()=>estimate(m,{projectId:'p',shotId:'s',model:m.id,prompt:'A blue square',resolution:m.resolutions[0],aspectRatio:m.aspectRatios[0],references:[],maxAttempts:1}),/price_unavailable/)
 assert.equal(models.find(m=>m.id==='Seedance 2.5')!.durations,undefined)
 assert.equal(models.find(m=>m.id==='Seedance 2.5')!.maxPrompt,8192)
 assert.equal(models.some(m=>m.id==='suno'),false)
})
