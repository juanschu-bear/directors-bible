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
