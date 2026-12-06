import {test} from 'node:test'
import assert from 'node:assert/strict'
import {CREW,actOf,emptyCrew,foldRoom} from '../lib/cut-crew'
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
 assert.equal(waitBefore(e,0),250);assert.equal(waitBefore(e,1),110);assert.equal(Math.round(waitBefore(e,2)),990);assert.equal(waitBefore(e,3),2200);assert.equal(waitBefore(e,3,'fast'),240);assert.equal(waitBefore(e,1,'fast'),62);assert.equal(waitBefore(e,3,'turbo'),110);assert.equal(waitBefore(e,0,'turbo'),110)
})
test('the music level becomes a closed curve, and text falls back to a language that exists',()=>{
 assert.equal(mixPath([],40),'');assert.equal(mixPath([[0,1],[20,0],[80,.5]],40),'M0.0,100 L0.0,14.0 L500.0,92.0 L1000.0,53.0 L1000.0,100 Z');assert.equal(mixPath([[4,1],[10,.5]],40),'M100.0,100 L100.0,14.0 L250.0,53.0 L250.0,100 Z')
 assert.equal(say({en:'hi'},'de'),'hi');assert.equal(say('same','es'),'same');assert.equal(say(null,'de'),'');assert.equal(clock(98.9),'1:39')
})
test('every line of the log remembers its step, and every step has the colour of its material',()=>{
 const s=[ev(1,'listen','log',{text:'a'}),ev(2,'music','log',{text:'b'}),ev(3,'deliver','log',{text:'c'})].reduce(applyCut,emptyCut())
 assert.deepEqual(s.log.map(l=>[l.seq,l.step,STEP_KIND[l.step]]),[[1,'listen','voice'],[2,'music','music'],[3,'deliver','made']])
 assert.deepEqual(CUT_STEPS.map(x=>STEP_KIND[x]),['pic','voice','voice','voice','pic','music','made','made'])
})

test('every event is the work of 1 director, who walks to its place on the table; without work he stands at home',()=>{
 const events=[ev(1,'material','clips',{items:[{key:'S01',frame:'a.jpg'}]}),ev(2,'timeline','timeline',{duration:40}),ev(3,'timeline','place',{lane:'pic',at:10,dur:20,frame:'a.jpg'}),ev(4,'timeline','place',{lane:'pic',at:30,dur:10,card:'NOW'}),
  ev(5,'timeline','caption',{at:10,text:'70 YEARS',behind:true}),ev(6,'music','fx',{at:30,label:{de:'Schlag',en:'Hit'}}),ev(7,'music','move',{from:0,to:8,db:-12,why:'quieter'}),ev(8,'check','frame',{frame:'a.jpg'}),ev(9,'check','log',{text:'fine'})]
 const room=foldRoom(events),by=Object.fromEntries(room.crew.map(p=>[p.role,p]))
 assert.deepEqual(room.crew.map(p=>p.role),[...CREW]);assert.equal(room.last,'check')
 assert.deepEqual(by.runner.at,{lane:'pic',x:.5});assert.deepEqual(by.runner.from,{lane:'shelf',x:.04});assert.equal(by.runner.carry,'a.jpg');assert.equal(by.runner.done,2)
 assert.deepEqual(by.cut.at,{lane:'pic',x:.875});assert.deepEqual(by.caps.at,{lane:'caps',x:.25});assert.deepEqual(by.caps.text,{txt:'70 YEARS'});assert.deepEqual(by.fx.at,{lane:'fx',x:.75})
 assert.deepEqual(by.music.at,{lane:'music',x:.1});assert.deepEqual(by.music.text,{txt:'quieter'});assert.equal(by.check.seq,9);assert.equal(by.check.at.lane,'pic')
 assert.deepEqual(room.state.caps,[{at:10,text:'70 YEARS',behind:true}]);assert.deepEqual(applyCut(emptyCut(),ev(1,'timeline','caption',{at:1,text:{de:'Hallo',en:'Hello'}})).caps[0].text,{de:'Hallo',en:'Hello'});assert.equal(room.state.fx.length,1)
 assert.equal(by.voice.seq,0);assert.deepEqual(by.voice.at,{lane:'voice',x:.13});assert.equal(actOf(ev(8,'check','frame',{}),room.state,emptyCrew()),null)
 const half=foldRoom(events,2);assert.equal(half.crew.find(p=>p.role==='runner')?.carry,null);assert.equal(half.last,'cut')
})
test('a fine cut: pauses go 1 by 1, a picture is trimmed, the level grows point by point, and the table knows where it works',()=>{
 const events=[ev(1,'listen','gaps',{items:[[1,2]]},0),ev(2,'listen','gaps',{items:[[5,6]]},1),ev(3,'pauses','gap_cut',{i:1},2),ev(4,'pauses','gap_cut',{i:1},3),ev(5,'pauses','gap_cut',{i:9},4),
  ev(6,'timeline','timeline',{duration:40},5),ev(7,'timeline','place',{lane:'pic',at:0,dur:10,frame:'a.jpg',clip:'S01'},6),ev(8,'timeline','place',{lane:'pic',at:10,dur:10,frame:'b.jpg'},7),
  ev(9,'timeline','trim',{index:1,dur:4},8),ev(10,'music','mix_point',{t:0,level:1},9),ev(11,'music','mix_point',{t:20,level:.5},10),ev(12,'music','mix_point',{t:'x'},11),ev(13,'music','trim',{index:0,at:2,beat:true},12)]
 const room=foldRoom(events),s=room.state
 assert.deepEqual(s.gaps,[[1,2],[5,6]]);assert.deepEqual(s.gone,[1])
 assert.equal(s.pic[0].clip,'S01');assert.equal(s.pic[1].clip,null);assert.equal(s.pic[1].dur,4);assert.equal(s.pic[0].at,2);assert.equal(s.pic[0].dur,10)
 assert.deepEqual(s.mix,[[0,1],[20,.5]])
 assert.equal(room.head,2);assert.equal(room.headSeq,13)
 assert.equal(foldRoom(events,6).head,null);assert.equal(foldRoom(events,9).head,10);assert.equal(foldRoom(events,11).head,20)
 const cut=room.crew.find(p=>p.role==='cut')!;assert.deepEqual(cut.text,{key:'trimBeat',v:{n:1}})
 // Every walk leaves a trail, the oldest ones fall off.
 assert.ok(room.trail.length>0&&room.trail.every(w=>w.from.lane!==w.at.lane||w.from.x!==w.at.x));assert.equal(room.trail.at(-1)?.seq,13)
 const many=Array.from({length:40},(_,i)=>ev(i+1,'timeline','place',{lane:'voice',at:i,dur:1},i));assert.equal(foldRoom([ev(0,'timeline','timeline',{duration:40},0),...many]).trail.length,14)
})

test('a piece being cut shows its picture and moves the cutter and the playhead to it', () => {
  const ev = (seq: number, kind: string, data: Record<string, unknown>, step: CutEvent['step'] = 'timeline'): CutEvent => ({ seq, step, kind, data, t: seq })
  const events = [
    ev(1, 'timeline', { duration: 10 }),
    ev(2, 'place', { lane: 'pic', at: 0, dur: 4, frame: 'a.jpg', clip: 'c1' }),
    ev(3, 'place', { lane: 'pic', at: 4, dur: 6, frame: 'b.jpg', clip: 'c1' }),
    ev(4, 'frame', { frame: 'x.jpg' }, 'check'),
    ev(5, 'cut_part', { index: 1 }, 'check'),
  ]
  const room = foldRoom(events)
  assert.equal(room.state.monitor.frame, 'b.jpg')
  assert.equal(room.head, 4)
  assert.equal(room.last, 'cut')
  // An index that does not exist changes nothing but the step.
  assert.equal(applyCut(room.state, ev(6, 'cut_part', { index: 9 }, 'check')).monitor.frame, 'b.jpg')
})

test('the next video of an order clears the timeline and keeps the material and the voice', () => {
  const ev = (seq: number, kind: string, data: Record<string, unknown>, step: CutEvent['step'] = 'timeline'): CutEvent => ({ seq, step, kind, data, t: seq })
  const s = foldCut([
    ev(1, 'clips', { items: [{ key: 'c1', frame: 'c.jpg' }] }, 'material'),
    ev(2, 'sentences', { items: [{ t: 0.5, text: 'Hola.' }] }, 'listen'),
    ev(3, 'place', { lane: 'pic', at: 0, dur: 4, frame: 'a.jpg' }),
    ev(4, 'caption', { at: 0.5, text: 'Hola.' }),
    ev(5, 'deliver', { variantId: 'v1', title: 'A', duration: 4, format: '9:16', frame: null }, 'deliver'),
    ev(6, 'clear', { duration: 7 }),
  ])
  assert.equal(s.pic.length, 0)
  assert.equal(s.caps.length, 0)
  assert.equal(s.delivered, null)
  assert.equal(s.duration, 7)
  assert.equal(s.clips.length, 1)
  assert.equal(s.sentences.length, 1)
})

test('the last pass of a render walks the captions director along the film second by second', () => {
  const ev = (seq: number, kind: string, data: Record<string, unknown>, step: CutEvent['step'] = 'timeline'): CutEvent => ({ seq, step, kind, data, t: seq })
  const room = foldRoom([ev(1, 'timeline', { duration: 20 }), ev(2, 'burn', { t: 5, caps: true }, 'check'), ev(3, 'burn', { t: 10, caps: true }, 'check')])
  assert.equal(room.head, 10)
  assert.equal(room.last, 'caps')
  const caps = room.crew.find((p) => p.role === 'caps')!
  assert.equal(caps.at.lane, 'caps')
  assert.equal(caps.at.x, 0.5)
  assert.equal(foldRoom([ev(1, 'timeline', { duration: 20 }), ev(2, 'burn', { t: 4 }, 'check')]).last, 'check')
})
