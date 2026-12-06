import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blockPlan,durationForModel,edlCsv,hasAction,shotsWithoutAction} from '../lib/video-plan'
import type {ModelSpec} from '../lib/buzzy/contracts'
const model:ModelSpec={id:'fixture',name:'Fixture',kind:'clip',provider:'',maxAudios:0,maxVideos:0,maxPrompt:1000,maxRefs:1,resolutions:['720p'],aspectRatios:['16:9'],minDuration:4,maxDuration:8,durations:[4,6,8],prices:[{resolution:'720p',credits:1,per:'second'}]}
test('short-shot trim and combined-block duration obey discrete model values',()=>{assert.equal(durationForModel(1.5,model),4);assert.equal(durationForModel(5,model),6);assert.throws(()=>durationForModel(9,model))})
test('cut offsets and both prompt forms preserve film order',()=>{const shots=[1,2].map(no=>({id:String(no),no,dur:1.5,desc:'A room',action:'Turns',size:'CU',angle:'eye',move:'static',vo:null}));const p=blockPlan(shots,'timestamped');assert.equal(p.duration,3);assert.deepEqual(p.cuts.map(c=>c.start),[0,1.5]);assert.ok(p.prompt.includes('[1.50–3.00s]'));assert.ok(!blockPlan(shots,'continuous').prompt.includes('[1.50'));assert.ok(edlCsv([{shot:1,tryId:'id',path:'path',sourceIn:2,duration:1.5,timelineIn:0}]).includes('1,id,2,3.5,0,1.5'))})
test('a shot without an action gets no clip, standing or looking alone is no action',()=>{
 const mk=(action:string,no=1)=>({no,action})
 assert.equal(hasAction(mk('')),false);assert.equal(hasAction(mk('Marcus sits still.')),false);assert.equal(hasAction(mk('She looks at the sea.')),false);assert.equal(hasAction(mk('is standing at the window')),false);assert.equal(hasAction(mk('The old man waits.')),false)
 assert.equal(hasAction(mk('Turns')),true);assert.equal(hasAction(mk('Stands up')),true);assert.equal(hasAction(mk('Hands him the envelope.')),true);assert.equal(hasAction(mk('She looks up and grabs the glass.')),true);assert.equal(hasAction(mk('Rises, knocks over the chair, reaches for the letter.')),true);assert.equal(hasAction(mk('She winds her watch.')),true);assert.equal(hasAction(mk('He pauses the video.')),true);assert.equal(hasAction(mk('She rests the glass on the table.')),true);assert.equal(hasAction(mk('Sits down heavily.')),true);assert.equal(hasAction(mk('He stares ahead.')),false);assert.equal(hasAction(mk('Lingers')),false)
 assert.deepEqual(shotsWithoutAction([mk('Turns',1),mk('',2),mk('waits',3)]).map(s=>s.no),[2,3])
})
test('the clip prompt demands an action in every part and no idle camera drift',()=>{
 const p=blockPlan([{id:'1',no:1,dur:2,desc:'A room.',action:'  Slams the door. ',size:'CU',angle:'eye',move:'static',vo:null}],'continuous').prompt
 assert.ok(p.includes('one action that begins and ends inside its seconds'));assert.ok(p.includes('never the only thing that moves'));assert.ok(!p.includes('slow, controlled'));assert.ok(p.includes('A room. Slams the door.'))
})
