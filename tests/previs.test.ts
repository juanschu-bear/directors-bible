import test from 'node:test'
import assert from 'node:assert/strict'
import {cameraPlan, moves, pose, suggestedRig, previewOrder} from '../lib/previs'
import {dimensions} from '../lib/film-format'

const shot={id:'a',no:2,move:'Dolly in',size:'Wide',angle:'low',dur:2.5,action:'',reference:'private-url'}
test('shot cues produce editable defaults and unknown moves stay still',()=>{
  const rig=suggestedRig(shot)
  assert.equal(rig.move,'push')
  assert.equal(rig.height,.65)
  assert.equal(rig.distance,7)
  assert.equal(suggestedRig({...shot,move:'Schwenk nach links'}).move,'pan')
  assert.equal(suggestedRig({...shot,move:'desconocido'}).move,'fixed')
  for(const move of moves){
    const from=pose({...rig,move},0), to=pose({...rig,move},1)
    if(move==='fixed') assert.deepEqual(from,to)
    else assert.notDeepEqual(from,to)
    if(move==='orbit')assert.ok(Math.abs(Math.hypot(from.x,from.z)-rig.distance)<1e-8)
  }
})
test('export includes endpoints and no reference URLs',()=>{
  const p=cameraPlan([shot],[suggestedRig(shot)],'9:16')
  assert.equal(p.shots[0].frames.length,60)
  assert.equal(p.shots[0].frames[0].z,8.2)
  assert.equal(p.shots[0].frames.at(-1)?.z,7)
  assert.equal(JSON.stringify(p).includes('private-url'),false)
})
test('even final cut dimensions follow the project format',()=>{
  assert.deepEqual(dimensions('9:16'),{width:1080,height:1920})
  assert.deepEqual(dimensions('1:1'),{width:1080,height:1080})
  assert.deepEqual(dimensions('16:9'),{width:1920,height:1080})
  assert.throws(()=>dimensions('9:0'))
})
test('preview follows the block order and drops unselected shots',()=>{
  const shots=[{no:1},{no:2},{no:3}]
  assert.deepEqual(previewOrder(shots,[]),shots)
  assert.deepEqual(previewOrder(shots,[{shot_from:3,shot_to:3},{shot_from:1,shot_to:1}]),[{no:3},{no:1}])
})

import {direction,budget} from '../lib/direction'
import type {ModelSpec} from '../lib/buzzy/contracts'

test('script directions, dialogue bridges and lighting survive preview export',()=>{
  const moving={...shot,action:'Sie geht nach links.',desc:'Im Abendlicht',move:''}
  const {rig}=direction(moving,shot)
  assert.equal(rig.move,'left')
  assert.equal(rig.light,'gold')
  assert.equal(rig.cut,'action')
  const locked=direction({...moving,move:'locked',desc:'Nacht'}, {...shot,vo:'Hallo'})
  assert.equal(locked.rig.move,'fixed')
  assert.equal(locked.rig.light,'night')
  assert.equal(locked.rig.cut,'sound')
  assert.equal(direction(shot).rig.cut,'end')
  assert.equal(cameraPlan([shot],[rig],'9:16').shots[0].rig.cut,'action')
})
const model:ModelSpec={id:'m',name:'test',provider:'',kind:'clip',maxAudios:0,maxVideos:0,maxRefs:1,maxPrompt:100,
  resolutions:['720p'],aspectRatios:['9:16'],minDuration:5,maxDuration:10,durations:[5,10],
  prices:[{resolution:'720p',credits:1.5,per:'second'}]}
const block={count:2,model:'m',resolution:'720p',duration:5}
test('estimate charges once per block and applies discrete durations on edits',()=>{
  const a=suggestedRig(shot)
  const price=(seconds:number,m=model)=>budget([shot,shot],[a,{...a,seconds}],[block],[m])[0]
  assert.equal(price(2.5).credits,7.5)
  assert.equal(price(2.6).credits,15)
  assert.equal(price(2.6,{...model,prices:[{...model.prices[0],per:'generation'}]}).credits,1.5)
  assert.equal(price(8).split,true)
  assert.equal(price(8).credits,null)
  assert.equal(price(1,{...model,prices:[]}).credits,null)
  assert.equal(price(1).billed,5)
})
