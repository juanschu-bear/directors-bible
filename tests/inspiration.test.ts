import {test} from 'node:test'
import assert from 'node:assert/strict'
import {actualCost,estimateCost,sheetPlan,analysisPrompt,ideaText,inspirationAnalysis,inspirationRequest,parseAnalysis,slotRequest,toSeconds,transcriptLines} from '../lib/inspiration-shared'
const id='6a4f3c0e-2f1b-4e0a-9a54-0f6f4f1f2a11'
const idea={title:'Das Etikett',hook:'Ein Zettel klebt an deiner Stirn.',concept:'Du befragst die Figuren.',figures:[{name:'Etikett',stands:'das Urteil anderer'}],resolution:'Die Wahrnehmung saß die ganze Zeit daneben.',world:'Ein Archiv bei Nacht.'}
const full={summary:'s',whyItWorks:['a'],structure:[{at:'0:00',what:'x'}],figures:'f',world:'w',captions:'c',rhythm:'r',takeaways:['t'],ideas:[idea,idea,idea]}
test('a shared video is announced by counts; frames and film go straight into storage',()=>{
 const ok={id,projectId:id,title:'Reel',language:'de',duration:108.6,frames:108,sheets:8}
 const v=inspirationRequest.parse(ok);assert.equal(v.voice,'');assert.equal(v.video,false);assert.equal(v.sound,false)
 assert.throws(()=>inspirationRequest.parse({...ok,sheets:0}));assert.throws(()=>inspirationRequest.parse({...ok,sheets:9}));assert.throws(()=>inspirationRequest.parse({...ok,language:'fr'}));assert.throws(()=>inspirationRequest.parse({...ok,userId:id}))
 assert.ok(slotRequest.parse({projectId:id,sheets:4,video:{type:'video/quicktime',size:1000}}));assert.throws(()=>slotRequest.parse({projectId:id,sheets:4,video:{type:'video/avi',size:1000}}));assert.throws(()=>slotRequest.parse({projectId:id,sheets:4,video:{type:'video/mp4',size:600*1024*1024}}))
})
test('time markers are seconds, whatever way they were written',()=>{
 assert.equal(toSeconds(14.26),14.3);assert.equal(toSeconds('1:05'),65);assert.equal(toSeconds('0:08'),8);assert.equal(toSeconds('12s'),12);assert.equal(toSeconds(null),null);assert.equal(toSeconds('soon'),null);assert.equal(toSeconds(-1),null)
})
test('an older, shorter analysis still reads, and a deep one keeps its markers',()=>{
 const old=inspirationAnalysis.parse(full);assert.deepEqual(old.whyItWorks,[{text:'a',at:null}]);assert.equal(old.structure[0].at,0);assert.deepEqual(old.psychology,[]);assert.deepEqual(old.ideas[0].from,[])
 const deep=inspirationAnalysis.parse({...full,hook:{what:'w',why:'y',at:1.5},whyItWorks:[{point:'p',at:'0:14'}],takeaways:[{rule:'r',at:3}],psychology:[{name:'Offene Frage',how:'h',at:2}],ideas:[{...idea,from:[{seen:'s',at:14,became:'b'}],firstShots:['1']}]})
 assert.deepEqual(deep.whyItWorks,[{text:'p',at:14}]);assert.deepEqual(deep.takeaways,[{text:'r',at:3}]);assert.equal(deep.hook?.at,1.5);assert.equal(deep.ideas[0].from[0].at,14)
})
test('spoken words become lines that break at a new speaker or a long pause',()=>{
 const w=(text:string,start:number,speaker='speaker_0')=>({text,start,end:start+.3,type:'word',speaker_id:speaker}),sp={text:' ',type:'spacing'}
 const lines=transcriptLines([w('Why',0),sp,w('now?',.4),sp,w('Because',.9,'speaker_1'),sp,w('later',3.5,'speaker_1')])
 assert.deepEqual(lines.map(l=>[l.at,l.speaker,l.text]),[[0,'0','Why now?'],[.9,'1','Because'],[3.5,'1','later']])
})
test('the answer is read as 1 object even inside a code fence, and refused when a part is missing',()=>{
 assert.equal(parseAnalysis('```json\n'+JSON.stringify(full)+'\n```').ideas.length,3)
 assert.throws(()=>parseAnalysis('sorry'));assert.throws(()=>parseAnalysis(JSON.stringify({...full,ideas:[]})));assert.throws(()=>parseAnalysis(JSON.stringify({...full,takeaways:undefined})))
})
test('an idea becomes the text of the first writing step',()=>{
 const text=ideaText({...idea,from:[],firstShots:['Nah: ein Zettel.']});assert.match(text,/1\. Nah: ein Zettel\./);assert.match(text,/^Das Etikett\n\nEin Zettel/);assert.match(text,/- Etikett: das Urteil anderer/);assert.ok(!/\n\n\n/.test(text))
})
test('the brief asks for inspiration in the user\u2019s own voice and forbids a rebuild',()=>{
 const p=analysisPrompt({title:'Reel',liked:'die Figuren',voice:'Wahrnehmung statt Interpretation',language:'es',duration:108.6,frames:72})
 assert.match(p.system,/INSPIRATION, never a template/);assert.match(p.system,/Never reuse the admired video/);assert.match(p.system,/Answer in Spanish/);assert.match(p.system,/at least 6 entries/)
 assert.match(p.prompt,/Wahrnehmung statt Interpretation/);assert.match(p.prompt,/72 still frames/);assert.match(p.system,/Never identify a real person/);assert.match(p.system,/you have no audio/)
 const h=analysisPrompt({title:'Reel',liked:'',voice:'',language:'de',duration:60,frames:60,transcript:[{at:2,speaker:'0',text:'Hallo'}]});assert.match(h.prompt,/\[2s 0\] Hallo/);assert.match(h.system,/quote at most 6 short lines/)
 const c=analysisPrompt({title:'Reel',liked:'',voice:'',language:'de',duration:108,frames:100,from:2.4,to:106});assert.match(c.prompt,/starts at second 2\.4 and ends at second 106/);assert.match(c.prompt,/runs 104 seconds/)
 assert.throws(()=>inspirationRequest.parse({id,projectId:id,title:'R',language:'de',duration:60,frames:60,sheets:4,from:30,to:20}));assert.equal(inspirationRequest.parse({id,projectId:id,title:'R',language:'de',duration:60,frames:60,sheets:4,from:2,to:58}).to,58)
})
test('the price of an analysis is known before it starts and exact afterwards',()=>{
 const plan=sheetPlan(886,1920,106);assert.equal(plan.count,106);assert.equal(plan.sheets.length,8);assert.deepEqual(plan.sheets[0],{w:1520,h:1974})
 const e=estimateCost(plan.sheets,106,true);assert.ok(e.low>0.11&&e.low<0.14,String(e.low));assert.ok(e.high>0.21&&e.high<0.24,String(e.high));assert.ok(Math.abs(e.sound-106/3600*.2)<1e-9)
 assert.equal(estimateCost(plan.sheets,106,false).sound,0);assert.equal(actualCost(30000,8000),0.14);assert.ok(Math.abs(actualCost(30000,8000,180)-0.15)<1e-9)
 assert.equal(sheetPlan(1920,1080,20).sheets.length,2)
})
