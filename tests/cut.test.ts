import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyCut,clock,cutEventInput,emptyCut,foldCut,framePaths,mapFrames,mixPath,say,waitBefore,type CutEvent,STEP_KIND,CUT_STEPS} from '../lib/cut-events'
const ev=(seq:number,step:CutEvent['step'],kind:string,data:Record<string,unknown>={},t=seq):CutEvent=>({seq,step,kind,data,t})
test('a cut event names a known step and stays small',()=>{
 assert.deepEqual(cutEventInput.parse({step:'music',kind:'move'}).data,{})
 assert.throws(()=>cutEventInput.parse({step:'render',kind:'log'}));assert.throws(()=>cutEventInput.parse({step:'music',kind:'Move!'}))
 assert.throws(()=>cutEventInput.parse({step:'music',kind:'log',data:{text:'x'.repeat(20_001)}}));assert.throws(()=>cutEventInput.parse({step:'music',kind:'log',userId:'x'}))
})
test('the events fold into the picture of the cutting room, up to any point of the playback',()=>{
 const events=[ev(1,'material','clips',{items:[{key:'S01',frame:'a.jpg'},{key:'S02',frame:'b.jpg'}]}),ev(2,'listen','sentences',{items:[{t:0,text:'One.'},{t:4.4,text:'Two.'}]}),
  ev(3,'listen','gaps',{items:[[3.66,4.4],[5.2,'x']]}),ev(4,'select','use',{items:[{i:1,use:2},{i:0,use:0},{i:9,use:1}]}),ev(5,'pauses','tighten',{removed:5.45}),
  ev(6,'timeline','place',{lane:'pic',at:0,dur:2,frame:'a.jpg'}),ev(7,'timeline','place',{lane:'pic',at:2,dur:1.5,card:'UNTIL NOW'}),ev(8,'timeline','place',{lane:'voice',at:.3,dur:3}),
  ev(9,'music','move',{from:0,to:4,db:-12,why:{de:'leiser',en:'quieter'}}),ev(10,'check','replace',{index:0,frame:'b.jpg'}),ev(11,'deliver','deliver',{variantId:'v',title:'T',duration:38.8,format:'16:9'})]
 const s=foldCut(events)
 assert.equal(s.step,'deliver');assert.equal(s.clips.length,2);assert.deepEqual(s.gaps,[[3.66,4.4]]);assert.deepEqual(s.sentences.map(x=>x.use),[0,2]);assert.equal(s.tightened,5.45)
 assert.deepEqual(s.pic.map(b=>[b.frame,b.card,b.mark]),[['b.jpg',null,'fixed'],[null,'UNTIL NOW',null]]);assert.equal(s.narr.length,1);assert.equal(s.moves[0].db,-12);assert.equal(s.delivered?.title,'T')
 const half=foldCut(events,5);assert.equal(half.step,'pauses');assert.equal(half.pic.length,0);assert.equal(half.delivered,null)
})
test('an event of a kind this page does not know only moves the step',()=>{
 const s=applyCut(emptyCut(),ev(1,'check','hologram',{x:1}));assert.equal(s.step,'check');assert.deepEqual({...s,step:null},emptyCut())
 const b=applyCut(emptyCut(),ev(1,'timeline','busy',{text:'rendering'}));assert.equal(b.busy,'rendering');assert.equal(applyCut(b,ev(2,'timeline','log',{text:'x'})).busy,null)
})
test('pictures in events are found and swapped for links, whatever does not belong is dropped',()=>{
 const data={frame:'u/cut-1/a.jpg',frames:['u/cut-1/b.jpg',7],items:[{key:'S01',frame:'other/x.jpg'},{t:1}]}
 assert.deepEqual(framePaths(data),['u/cut-1/a.jpg','u/cut-1/b.jpg','other/x.jpg'])
 assert.deepEqual(mapFrames(data,p=>p.startsWith('u/cut-1/')?`https://x/${p}`:null),{frame:'https://x/u/cut-1/a.jpg',frames:['https://x/u/cut-1/b.jpg',null],items:[{key:'S01',frame:null},{t:1}]})
})
test('playback keeps the rhythm but never makes anyone wait',()=>{
 const e=[ev(1,'material','log',{},0),ev(2,'material','log',{},0.01),ev(3,'listen','log',{},1),ev(4,'listen','log',{},95)]
 assert.equal(waitBefore(e,0),250);assert.equal(waitBefore(e,1),110);assert.equal(Math.round(waitBefore(e,2)),990);assert.equal(waitBefore(e,3),2200);assert.equal(waitBefore(e,3,4),550)
})
test('the music level becomes a closed curve, and text falls back to a language that exists',()=>{
 assert.equal(mixPath([],40),'');assert.equal(mixPath([[0,1],[20,0],[80,.5]],40),'M0,100 L0.0,14.0 L500.0,92.0 L1000.0,53.0 L1000,100 Z')
 assert.equal(say({en:'hi'},'de'),'hi');assert.equal(say('same','es'),'same');assert.equal(say(null,'de'),'');assert.equal(clock(98.9),'1:39')
})
test('every line of the log remembers its step, and every step has the colour of its material',()=>{
 const s=[ev(1,'listen','log',{text:'a'}),ev(2,'music','log',{text:'b'}),ev(3,'deliver','log',{text:'c'})].reduce(applyCut,emptyCut())
 assert.deepEqual(s.log.map(l=>[l.seq,l.step,STEP_KIND[l.step]]),[[1,'listen','voice'],[2,'music','music'],[3,'deliver','made']])
 assert.deepEqual(CUT_STEPS.map(x=>STEP_KIND[x]),['pic','voice','voice','voice','pic','music','made','made'])
})
