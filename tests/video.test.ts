import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blockPlan,durationForModel,edlCsv} from '../lib/video-plan'
import type {ModelSpec} from '../lib/buzzy/contracts'
const model:ModelSpec={id:'fixture',name:'Fixture',kind:'clip',provider:'',maxAudios:0,maxVideos:0,maxPrompt:1000,maxRefs:1,resolutions:['720p'],aspectRatios:['16:9'],minDuration:4,maxDuration:8,durations:[4,6,8],prices:[{resolution:'720p',credits:1,per:'second'}]}
test('short-shot trim and combined-block duration obey discrete model values',()=>{assert.equal(durationForModel(1.5,model),4);assert.equal(durationForModel(5,model),6);assert.throws(()=>durationForModel(9,model))})
test('cut offsets and both prompt forms preserve film order',()=>{const shots=[1,2].map(no=>({id:String(no),no,dur:1.5,desc:'A room',action:'Turns',size:'CU',angle:'eye',move:'static',vo:null}));const p=blockPlan(shots,'timestamped');assert.equal(p.duration,3);assert.deepEqual(p.cuts.map(c=>c.start),[0,1.5]);assert.ok(p.prompt.includes('[1.50–3.00s]'));assert.ok(!blockPlan(shots,'continuous').prompt.includes('[1.50'));assert.ok(edlCsv([{shot:1,tryId:'id',path:'path',sourceIn:2,duration:1.5,timelineIn:0}]).includes('1,id,2,3.5,0,1.5'))})
