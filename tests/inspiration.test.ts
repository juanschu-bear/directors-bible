import {test} from 'node:test'
import assert from 'node:assert/strict'
import {actualCost,ANSWER_LIMIT,breakdownPrompt,closeJson,packAnalysis,estimateCost,estimateIdeasCost,ideaText,ideasPrompt,inspirationRequest,parseBreakdown,parseIdeas,readAnalysis,readBreakdown,readIdeas,readMeta,rescueBreakdown,rescueIdeas,retryRequest,sheetPlan,slotRequest,toSeconds,transcriptLines} from '../lib/inspiration-shared'
import {LISTEN_WITHIN_MS,QUESTION_NEEDS_MS,RUN_BUDGET_MS,runAnalysis,runRow,type RowPatch,type RunIO,type RunRow} from '../lib/inspiration-run'
import type {AIProvider,AIRequest} from '../lib/ai/provider'
import type {TranscriptLine} from '../lib/inspiration-shared'
import {pitchPrompt,parsePitches,ideaFields} from '../lib/inspiration-shared'
import {buildGround,brandInput,knowledgeInput,readBrand,readMinds,DEFAULT_MINDS,NOTES_LIMIT,type Ground} from '../lib/knowledge-shared'
const brand={who:'Juan, Gründer von ONIOKO',stands:'Wahrnehmen vor Interpretieren',audience:'Ecuador',terms:'Extended Expert, nie Avatar',rules:'Höchstens 30 Sekunden',proof:''}
const mindNames={reptile:'Reptilienhirn',proof:'Beweis',thesis:'Deine These',principles:'Erste Prinzipien',investor:'Der Investor'}
const G:Ground=buildGround(brand,DEFAULT_MINDS,mindNames,[{title:'Artikel',category:'Blog',body:'Todo te graba. Nada te conoce.'}])!
const P=JSON.stringify({pitches:[{mind:'Reptilienhirn',title:'Die Kiste',hook:'h',pitch:'p',borrows:'Beweiskarten'}]})
const id='6a4f3c0e-2f1b-4e0a-9a54-0f6f4f1f2a11'
const idea={title:'Das Etikett',hook:'Ein Zettel klebt an deiner Stirn.',concept:'Du befragst die Figuren.',figures:[{name:'Etikett',stands:'das Urteil anderer'}],resolution:'Die Wahrnehmung saß die ganze Zeit daneben.',world:'Ein Archiv bei Nacht.'}
const old={summary:'s',whyItWorks:['a'],structure:[{at:'0:00',what:'x'}],figures:'f',world:'w',captions:'c',rhythm:'r',takeaways:['t'],ideas:[idea,idea,idea]}
const deep={summary:'s',hook:{what:'w',why:'y',at:1.5},whyItWorks:[{point:'p',at:'0:14'}],structure:[{at:2,what:'x',job:'j'}],camera:'c',figures:'f',world:'w',captions:'c',rhythm:'r',sound:'laut',lines:[{at:3,text:'¿Qué?',why:'y'}],psychology:[{name:'Offene Frage',how:'h',at:2}],weak:['w'],formula:['f'],takeaways:[{rule:'r',at:3}]}
const input={title:'Reel',liked:'die Figuren',voice:'Wahrnehmung statt Interpretation',language:'es' as const,duration:108.6,frames:72}
test('a shared video is announced by counts; frames and film go straight into storage',()=>{
 const ok={id,projectId:id,title:'Reel',language:'de',duration:108.6,frames:108,sheets:8}
 const v=inspirationRequest.parse(ok);assert.equal(v.voice,'');assert.equal(v.video,false);assert.equal(v.sound,false)
 assert.throws(()=>inspirationRequest.parse({...ok,sheets:0}));assert.throws(()=>inspirationRequest.parse({...ok,sheets:9}));assert.throws(()=>inspirationRequest.parse({...ok,language:'fr'}));assert.throws(()=>inspirationRequest.parse({...ok,userId:id}))
 assert.ok(slotRequest.parse({projectId:id,sheets:4,video:{type:'video/quicktime',size:1000}}));assert.throws(()=>slotRequest.parse({projectId:id,sheets:4,video:{type:'video/avi',size:1000}}));assert.throws(()=>slotRequest.parse({projectId:id,sheets:4,video:{type:'video/mp4',size:600*1024*1024}}))
 assert.throws(()=>inspirationRequest.parse({...ok,from:30,to:20}));assert.equal(inspirationRequest.parse({...ok,from:2,to:58}).to,58)
 assert.equal(retryRequest.parse({id}).id,id);assert.throws(()=>retryRequest.parse({id:'x'}));assert.throws(()=>retryRequest.parse({id,voice:'x'}))
})
test('time markers are seconds, whatever way they were written',()=>{
 assert.equal(toSeconds(14.26),14.3);assert.equal(toSeconds('1:05'),65);assert.equal(toSeconds('0:08'),8);assert.equal(toSeconds('12s'),12);assert.equal(toSeconds(null),null);assert.equal(toSeconds('soon'),null);assert.equal(toSeconds(-1),null)
})
test('an older, shorter analysis still reads, and a deep one keeps its markers',()=>{
 const a=readAnalysis(old)!;assert.deepEqual(a.whyItWorks,[{text:'a',at:null}]);assert.equal(a.structure[0].at,0);assert.deepEqual(a.psychology,[]);assert.deepEqual(a.ideas[0].from,[]);assert.equal(a.hook,null);assert.equal(a.ideas.length,3)
 const d=readBreakdown(deep);assert.deepEqual(d.whyItWorks,[{text:'p',at:14}]);assert.deepEqual(d.takeaways,[{text:'r',at:3}]);assert.equal(d.hook?.at,1.5);assert.equal(d.sound,'laut')
 assert.equal(readIdeas({ideas:[{...idea,from:[{seen:'s',at:14,became:'b'}],firstShots:['1']}]})[0].from[0].at,14);assert.equal(readIdeas([{...idea,mind:'Reptilienhirn'}])[0].mind,'Reptilienhirn');assert.equal(readIdeas([idea])[0].mind,'')
})
test('what was stored reads back exactly as it was written',()=>{
 // The page reads the stored form, not the form the model wrote. Reading twice must change nothing, or a finished analysis would show as broken.
 const stored={...readBreakdown(deep),ideas:readIdeas([idea]),video:true,range:[2.4,106],listen:true,startedAt:'2026-12-01T17:00:00Z',heard:'yes',transcript:[{at:2,end:3,speaker:'0',text:'Hallo'}]}
 const once=readAnalysis(JSON.parse(JSON.stringify(stored)))!,twice=readAnalysis(JSON.parse(JSON.stringify(once)))!
 assert.deepEqual(twice,once);assert.deepEqual(once.whyItWorks,[{text:'p',at:14}]);assert.equal(once.sound,'laut');assert.equal(once.listen,true);assert.deepEqual(once.range,[2.4,106]);assert.equal(once.heard,'yes');assert.equal(once.transcript[0].text,'Hallo');assert.equal(once.ideas[0].title,'Das Etikett')
})
test('a sloppy answer is clipped and cleaned, never refused',()=>{
 const messy={summary:'x'.repeat(5000),hook:null,whyItWorks:[...Array(40).fill({point:'p'}),null,7,{at:3}],structure:'none',camera:null,figures:42,lines:[{text:'y'.repeat(900)},{why:'no text'}],psychology:[{how:'no name'},{name:'Kontrast'}],weak:['a',null,''],formula:undefined,takeaways:[{rule:'r'}]}
 const b=parseBreakdown(JSON.stringify(messy))
 assert.equal(b.summary.length,3200);assert.equal(b.hook,null);assert.equal(b.whyItWorks.length,12);assert.deepEqual(b.structure,[]);assert.equal(b.camera,'');assert.equal(b.figures,'42');assert.equal(b.lines.length,1);assert.equal(b.lines[0].text.length,240);assert.deepEqual(b.psychology,[{name:'Kontrast',how:'',at:null}]);assert.deepEqual(b.weak,['a']);assert.deepEqual(b.formula,[])
 assert.equal(parseIdeas(JSON.stringify({ideas:[...Array(9).fill(idea),{title:'ohne Text'}]})).length,5)
 assert.equal(parseIdeas('```json\n'+JSON.stringify({ideas:[idea]})+'\n```').length,1);assert.equal(parseIdeas('Here they are: '+JSON.stringify([idea,idea])).length,2);assert.equal(parseBreakdown('[Note] '+JSON.stringify(deep)).summary,'s')
})
test('an answer without substance is refused, so it is asked for again',()=>{
 assert.throws(()=>parseBreakdown('sorry'),/answer_not_json/);assert.throws(()=>parseBreakdown(JSON.stringify({...deep,summary:''})),/breakdown_empty/);assert.throws(()=>parseBreakdown(JSON.stringify({...deep,whyItWorks:[]})),/breakdown_empty/)
 assert.throws(()=>parseBreakdown('{"summary":"cut off in the mid'),/answer_not_json/);assert.throws(()=>parseIdeas(JSON.stringify({ideas:[]})),/ideas_empty/);assert.throws(()=>parseIdeas(JSON.stringify({ideas:[{title:'t'}]})),/ideas_empty/)
 assert.equal(readAnalysis({video:true,startedAt:'x'}),null);assert.equal(readAnalysis(null),null)
})
test('what is known about the film is kept apart from what the model wrote',()=>{
 const m=readMeta({video:true,range:[2,50],listen:false,startedAt:'2026-12-01T17:00:00Z',heard:'failed',sound:'the sound of the film'})
 assert.deepEqual([m.video,m.range,m.listen,m.heard],[true,[2,50],false,'failed'])
 // A row from before this was recorded says nothing about listening; then it is tried.
 const legacy=readMeta({video:true});assert.deepEqual([legacy.video,legacy.range,legacy.listen,legacy.startedAt,legacy.heard,legacy.transcript],[true,null,true,null,null,[]])
 assert.equal(readMeta(null).video,false)
})
test('spoken words become lines that break at a new speaker or a long pause',()=>{
 const w=(text:string,start:number,speaker='speaker_0')=>({text,start,end:start+.3,type:'word',speaker_id:speaker}),sp={text:' ',type:'spacing'}
 const lines=transcriptLines([w('Why',0),sp,w('now?',.4),sp,w('Because',.9,'speaker_1'),sp,w('later',3.5,'speaker_1')])
 assert.deepEqual(lines.map(l=>[l.at,l.speaker,l.text]),[[0,'0','Why now?'],[.9,'1','Because'],[3.5,'1','later']])
})
test('an idea becomes the text of the first writing step',()=>{
 const text=ideaText({...idea,mind:'',from:[],firstShots:['Nah: ein Zettel.']});assert.match(text,/1\. Nah: ein Zettel\./);assert.match(text,/^Das Etikett\n\nEin Zettel/);assert.match(text,/- Etikett: das Urteil anderer/);assert.ok(!/\n\n\n/.test(text))
})
test('question 1 takes the video apart within a stated size',()=>{
 const p=breakdownPrompt(input)
 assert.match(p.system,/never to rebuild it/);assert.match(p.system,/Answer in Spanish/);assert.match(p.system,/hard limits/);assert.match(p.system,/under 1,800 words/);assert.match(p.system,/Never identify a real person/);assert.match(p.system,/you have no audio/)
 assert.match(p.prompt,/72 still frames/);assert.match(p.prompt,/die Figuren/);assert.ok(!/"ideas"/.test(p.system),'the ideas are not part of question 1')
 const h=breakdownPrompt({...input,language:'de',transcript:[{at:2,speaker:'0',text:'Hallo'}]});assert.match(h.prompt,/\[2s 0\] Hallo/);assert.match(h.system,/exactly as spoken/)
 const c=breakdownPrompt({...input,duration:108,frames:100,from:2.4,to:106});assert.match(c.prompt,/starts at second 2\.4 and ends at second 106/);assert.match(c.prompt,/runs 104 seconds/)
})
test('a row from before the marked part was written down still tells the model what the frames show',()=>{
 // 75 frames of a 141 second file: the film maker had marked a part, about 1 frame per second, but where it starts was not kept.
 const p=breakdownPrompt({...input,duration:141,frames:75,covers:75});assert.match(p.prompt,/runs about 75 seconds/);assert.match(p.prompt,/only the part of this file that is the film/);assert.match(p.prompt,/file's own seconds/);assert.ok(!/starts at second/.test(p.prompt))
 assert.match(breakdownPrompt({...input,duration:141,frames:75,covers:75,transcript:[{at:2,speaker:'0',text:'Hallo'}]}).prompt,/leave out what the transcript says outside/)
 // When the frames cover the whole file, or the part is known, nothing is guessed.
 assert.match(breakdownPrompt({...input,duration:76,frames:75,covers:75}).prompt,/runs 76 seconds/);assert.match(breakdownPrompt({...input,duration:141,frames:75,covers:75,from:10,to:85}).prompt,/runs 75 seconds/)
})
test('an answer that stops in the middle is kept as far as it was written',()=>{
 assert.equal(closeJson('{"a":"x","b":"hel'),'{"a":"x"}');assert.equal(closeJson('{"a":"x","b"'),'{"a":"x"}');assert.equal(closeJson('{"a":[1,2],"b":{"x":1}'),'{"a":[1,2],"b":{"x":1}}');assert.equal(closeJson('{"a":1,"b":[{"x":"y"},{"x":"z'),'{"a":1,"b":[{"x":"y"}]}')
 assert.equal(closeJson('Sure: {"a":"with \\"quotes\\" and a , comma","b":[1,'),'{"a":"with \\"quotes\\" and a , comma","b":[1]}');assert.equal(closeJson('```json\n{"a":1}\n```'),'{"a":1}');assert.equal(closeJson('{"a":'),null);assert.equal(closeJson('no json here'),null);assert.equal(closeJson(''),null)
 // Cut at every possible place, a breakdown either comes back with what was complete or not at all: never as something broken.
 const full=JSON.stringify(deep);let kept=0
 for(let n=1;n<full.length;n++){const b=rescueBreakdown(full.slice(0,n));if(b){kept++;assert.equal(b.summary,'s');assert.ok(b.whyItWorks.length>0);assert.deepEqual(readBreakdown(JSON.parse(JSON.stringify(b))),b)}}
 assert.ok(kept>full.length/2,String(kept));assert.equal(rescueBreakdown(full.slice(0,20)),null);assert.equal(rescueBreakdown(full)?.takeaways.length,1)
 // Ideas: a finished idea is kept, one that stops before its resolution is not.
 const three=JSON.stringify({ideas:[idea,{...idea,title:'Zwei'},{...idea,title:'Drei'}]}),second=three.indexOf('"title":"Drei"')
 assert.deepEqual(rescueIdeas(three.slice(0,second+40))?.map(i=>i.title),['Das Etikett','Zwei']);assert.equal(rescueIdeas(three.slice(0,60)),null);assert.equal(rescueIdeas(three)?.length,3)
})
test('the ideas are written from the brand and the knowledge base, never from nothing',()=>{
 const b=readBreakdown(deep),pitch=pitchPrompt(input,b,G),pitches=parsePitches(P)
 // 2 pitches from each way of thinking in the round, cheap, so there is something to throw away.
 assert.match(pitch.system,/exactly 6 pitches/);assert.match(pitch.system,/"Reptilienhirn": The reptile brain/);assert.match(pitch.system,/"Deine These"/);assert.match(pitch.system,/under 600 words/);assert.match(pitch.system,/Answer in Spanish/)
 assert.match(pitch.system,/never a template/);assert.match(pitch.system,/borrows exactly 1 mechanism/);assert.match(pitch.system,/any other account could post unchanged is worthless/);assert.match(pitch.system,/Never invent facts/)
 assert.match(pitch.prompt,/Who speaks:\nJuan, Gründer von ONIOKO/);assert.match(pitch.prompt,/Rules every video must keep:\nHöchstens 30 Sekunden/);assert.match(pitch.prompt,/## Artikel \(Blog\)\nTodo te graba/);assert.match(pitch.prompt,/"psychology":\[\{"name":"Offene Frage"/);assert.match(pitch.prompt,/For this video the film maker adds:\nWahrnehmung statt Interpretation/)
 // The judge throws out what could be anyone's and writes the best 3 out.
 const p=ideasPrompt(input,b,G,pitches)
 assert.match(p.system,/judge them hard/);assert.match(p.system,/Keep the 3 strongest/);assert.match(p.system,/"mind": the way of thinking/);assert.match(p.system,/under 1,000 words/);assert.match(p.prompt,/THE PITCHES TO JUDGE:\n1\. \[Reptilienhirn\] Die Kiste\./);assert.match(p.prompt,/Who speaks:/)
 // Without pitches the 3 ideas are written directly, still from the round and the brand.
 const direct=ideasPrompt(input,b,G);assert.match(direct.system,/exactly 3 ideas, each from a different one/);assert.ok(!/PITCHES/.test(direct.prompt))
 // Nothing tells the model to make a subject up any more.
 for(const q of [pitch,p,direct])assert.ok(!/everyday subjects/.test(q.system+q.prompt))
 assert.deepEqual(parsePitches('{"pitches":[{"title":"t","pitch":"p"},{"title":"no pitch"}]}').length,1);assert.throws(()=>parsePitches('{"pitches":[]}'),/pitches_empty/)
})
test('the knowledge base: what counts as a brand, and how much of it 1 question carries',()=>{
 assert.equal(buildGround({...brand,who:''},DEFAULT_MINDS,mindNames,[]),null);assert.equal(buildGround({...brand,stands:''},DEFAULT_MINDS,mindNames,[]),null)
 assert.deepEqual(G.minds.map(m=>m.name),['Reptilienhirn','Beweis','Deine These']);assert.ok(!/Real cases/.test(G.brand),'an empty answer is left out')
 // Newest first, a long entry gives its beginning, and the whole stays within its limit.
 const many=Array.from({length:30},(_,i)=>({title:'T'+i,category:'',body:'x'.repeat(9000)})),g=buildGround(brand,DEFAULT_MINDS,mindNames,many)!
 assert.ok(g.notes.length<=NOTES_LIMIT+200,String(g.notes.length));assert.match(g.notes,/^## T0\n/);assert.ok(!/## T29/.test(g.notes))
 assert.deepEqual(readMinds(['thesis','nonsense','proof','thesis']),['thesis','proof']);assert.deepEqual(readMinds(['thesis']),DEFAULT_MINDS);assert.deepEqual(readMinds(null),DEFAULT_MINDS)
 assert.equal(readBrand({who:' Juan ',stands:7}).who,'Juan');assert.equal(readBrand(null).stands,'')
 assert.throws(()=>brandInput.parse({brand,minds:['thesis']}));assert.equal(brandInput.parse({brand,minds:['thesis','proof']}).minds.length,2);assert.throws(()=>brandInput.parse({brand:{...brand,extra:'x'},minds:DEFAULT_MINDS}))
 assert.equal(knowledgeInput.parse({title:'A',body:'b'}).category,'');assert.throws(()=>knowledgeInput.parse({title:'A',body:''}));assert.throws(()=>knowledgeInput.parse({title:'A',body:'b',source:'kein link'}));assert.equal(knowledgeInput.parse({title:'A',body:'b',source:'https://onioko.com/x'}).source,'https://onioko.com/x')
 assert.equal(retryRequest.parse({id}).ideas,false);assert.equal(retryRequest.parse({id,ideas:true}).ideas,true)
})
test('the price of an analysis is known before it starts and exact afterwards',()=>{
 const plan=sheetPlan(886,1920,106);assert.equal(plan.count,106);assert.equal(plan.sheets.length,8);assert.deepEqual(plan.sheets[0],{w:1520,h:1974})
 const e=estimateCost(plan.sheets,106,true);assert.ok(e.low>0.13&&e.low<0.16,String(e.low));assert.ok(e.high>0.20&&e.high<0.24,String(e.high));assert.ok(Math.abs(e.sound-106/3600*.2)<1e-9)
 assert.equal(estimateCost(plan.sheets,106,false).sound,0);assert.equal(actualCost(30000,8000),0.14);assert.ok(Math.abs(actualCost(30000,8000,180)-0.15)<1e-9)
 const i=estimateIdeasCost();assert.ok(i.low>0.05&&i.high<0.09&&i.low<i.high,JSON.stringify(i));assert.equal(sheetPlan(1920,1080,20).sheets.length,2)
})

// A model that answers from a script, so the order of the questions can be checked without a network.
const B=JSON.stringify(deep),I=JSON.stringify({ideas:[idea,{...idea,title:'Zwei'},{...idea,title:'Drei'}]})
const cut=(written='')=>Object.assign(new Error('model_output_truncated'),{usage:{input_tokens:1000,output_tokens:9000},written})
let pitching=false
function scripted(...answers:(string|Error)[]){
 const asked:AIRequest[]=[],pitched:AIRequest[]=[]
 const provider:AIProvider={async stream(request,onText){if(/^You pitch/.test(request.system)&&!pitching){pitched.push(request);return {text:P,model:'m',usage:{input_tokens:0,output_tokens:0}}}asked.push(request);const a=answers.shift();if(a===undefined)throw new Error('unexpected_question');if(a instanceof Error){const w=(a as {written?:string}).written;if(w)onText(w);throw a};return {text:a,model:'m',usage:{input_tokens:100,output_tokens:50}}}}
 return {provider,asked,pitched}
}
const images=[{base64:'x',mime:'image/jpeg' as const}]
test('an analysis is 2 questions: the breakdown with the pictures, then the ideas from the breakdown',async()=>{
 const {provider,asked}=scripted(B,I),kept:string[]=[]
 const r=await runAnalysis({ground:G,provider,input,images,onBreakdown:async b=>{kept.push(b.summary)}})
 assert.equal(asked.length,2);assert.equal(asked[0].images?.length,1);assert.equal(asked[0].maxTokens,ANSWER_LIMIT.breakdown);assert.equal(asked[1].images,undefined);assert.equal(asked[1].maxTokens,ANSWER_LIMIT.ideas);assert.match(asked[1].prompt,/Offene Frage/)
 assert.ok(asked[0].signal instanceof AbortSignal&&asked[1].signal instanceof AbortSignal,'every question can be stopped when time is up')
 assert.deepEqual(kept,['s']);assert.equal(r.failed,null);assert.deepEqual(r.cut,[]);assert.equal(r.ideas.length,3);assert.equal(r.breakdown?.summary,'s');assert.deepEqual(r.usage,{input:200,output:100});assert.equal(r.model,'m')
})
test('a cut-off answer is asked for again, shorter, and what it cost is counted',async()=>{
 const {provider,asked}=scripted(cut(),B,I)
 const r=await runAnalysis({ground:G,provider,input,images})
 assert.equal(asked.length,3);assert.ok(!/half as long/.test(asked[0].system));assert.match(asked[1].system,/half as long/);assert.equal(asked[1].images?.length,1)
 assert.equal(r.failed,null);assert.deepEqual(r.cut,[]);assert.equal(r.ideas.length,3);assert.deepEqual(r.usage,{input:1200,output:9100})
 const broken=scripted('{"summary":"half an ans',B,'not json',I);const r2=await runAnalysis({ground:G,provider:broken.provider,input,images});assert.equal(broken.asked.length,4);assert.equal(r2.failed,null);assert.equal(r2.ideas.length,3)
})
test('a failure of the connection is simply asked again, without telling the model to be shorter',async()=>{
 const {provider,asked}=scripted(new Error('Connection error.'),B,new Error('overloaded'),I)
 const r=await runAnalysis({ground:G,provider,input,images})
 assert.equal(asked.length,4);assert.ok(asked.every(q=>!/half as long/.test(q.system)));assert.equal(r.failed,null);assert.equal(r.ideas.length,3)
})
test('when the 2nd try fails too, what the cut-off answer had written is used',async()=>{
 // The 1st breakdown stops inside its last sections; the 2nd try brings nothing. The 1st one is kept as far as it got.
 const part=B.slice(0,B.indexOf('"weak"')+12)
 const {provider,asked}=scripted(cut(part),cut(''),I)
 const r=await runAnalysis({ground:G,provider,input,images})
 assert.equal(asked.length,3);assert.equal(r.failed,null);assert.deepEqual(r.cut,['breakdown']);assert.equal(r.breakdown?.summary,'s');assert.equal(r.breakdown?.psychology.length,1);assert.deepEqual(r.breakdown?.takeaways,[]);assert.equal(r.ideas.length,3)
 // The same for the ideas: 2 finished ideas of a cut-off answer are better than none.
 const two=I.slice(0,I.indexOf('"title":"Drei"')+30),again=scripted(B,cut(two),cut(''))
 const r2=await runAnalysis({ground:G,provider:again.provider,input,images})
 assert.equal(again.asked.length,3);assert.equal(r2.failed,null);assert.deepEqual(r2.cut,['ideas']);assert.deepEqual(r2.ideas.map(i=>i.title),['Das Etikett','Zwei'])
})
test('when the ideas fail the breakdown is kept, and only the ideas are written next time',async()=>{
 const {provider,asked}=scripted(B,cut(),'still not json'),kept:string[]=[]
 const r=await runAnalysis({ground:G,provider,input,images,onBreakdown:async b=>{kept.push(b.summary)}})
 assert.equal(asked.length,3);assert.deepEqual(kept,['s']);assert.equal(r.breakdown?.summary,'s');assert.deepEqual(r.ideas,[]);assert.equal(r.failed?.part,'ideas');assert.deepEqual(r.usage,{input:1200,output:9100})
 const again=scripted(I),r2=await runAnalysis({ground:G,provider:again.provider,input,images:[],breakdown:r.breakdown})
 assert.equal(again.asked.length,1);assert.equal(again.asked[0].images,undefined);assert.equal(r2.failed,null);assert.equal(r2.ideas.length,3);assert.equal(r2.breakdown?.summary,'s')
})
test('writing the breakdown down may fail without stopping the run',async()=>{
 const {provider}=scripted(B,I)
 const r=await runAnalysis({ground:G,provider,input,images,onBreakdown:async()=>{throw new Error('database_down')}})
 assert.equal(r.failed,null);assert.equal(r.ideas.length,3)
})
test('when even the breakdown fails twice, that is said, with what was spent',async()=>{
 const {provider,asked}=scripted(cut(),cut())
 const r=await runAnalysis({ground:G,provider,input,images})
 assert.equal(asked.length,2);assert.equal(r.breakdown,null);assert.deepEqual(r.failed,{part:'breakdown',reason:'model_output_truncated'});assert.deepEqual(r.usage,{input:2000,output:18000})
})
test('nothing is started that can no longer finish in time',async()=>{
 // A clock that the test moves: every answer takes as long as the script says.
 const timed=(spans:number[],...answers:(string|Error)[])=>{let t=0;const s=scripted(...answers);const provider:AIProvider={stream:async(q,on)=>{t+=spans.shift()??0;return s.provider.stream(q,on)}};return {provider,asked:s.asked,now:()=>t}}
 // The 1st breakdown is cut off so late that a 2nd try would not fit: no 2nd try, and no ideas either.
 const late=timed([RUN_BUDGET_MS-QUESTION_NEEDS_MS.breakdown.again+1],cut(),B),r=await runAnalysis({ground:G,provider:late.provider,input,images,now:late.now})
 assert.equal(late.asked.length,1);assert.equal(r.failed?.part,'breakdown')
 // Cut off late, but with most of it written: that is kept, and the ideas wait for the next try.
 const kept=timed([RUN_BUDGET_MS-QUESTION_NEEDS_MS.ideas.first+1],cut(B.slice(0,B.indexOf('"weak"')+12)),I),r2=await runAnalysis({ground:G,provider:kept.provider,input,images,now:kept.now})
 assert.equal(kept.asked.length,1);assert.equal(r2.breakdown?.summary,'s');assert.deepEqual(r2.cut,['breakdown']);assert.deepEqual(r2.failed,{part:'ideas',reason:'no_time'});assert.deepEqual(r2.ideas,[])
 // A slow but complete breakdown: the ideas are not started when their answer could not be finished, and the breakdown stands.
 const slow=timed([RUN_BUDGET_MS-QUESTION_NEEDS_MS.ideas.first+1],B,I),r3=await runAnalysis({ground:G,provider:slow.provider,input,images,now:slow.now})
 assert.equal(slow.asked.length,1);assert.equal(r3.breakdown?.summary,'s');assert.deepEqual(r3.failed,{part:'ideas',reason:'no_time'})
 // With time to spare, everything runs.
 const fine=timed([60_000,40_000],B,I),r4=await runAnalysis({ground:G,provider:fine.provider,input,images,now:fine.now})
 assert.equal(fine.asked.length,2);assert.equal(r4.failed,null);assert.equal(r4.ideas.length,3)
 // The ideas are cut off with too little time left to ask again: the finished ones are used.
 const two=I.slice(0,I.indexOf('"title":"Drei"')+30),tight=timed([60_000,RUN_BUDGET_MS-60_000-QUESTION_NEEDS_MS.ideas.again+1],B,cut(two),I),r6=await runAnalysis({ground:G,provider:tight.provider,input,images,now:tight.now})
 assert.equal(tight.asked.length,2);assert.equal(r6.failed,null);assert.deepEqual(r6.cut,['ideas']);assert.equal(r6.ideas.length,2)
 // A run that is given its end from outside keeps to it.
 const given=timed([50_000],B,I),r5=await runAnalysis({ground:G,provider:given.provider,input,images,now:given.now,until:60_000})
 assert.equal(given.asked.length,1);assert.deepEqual(r5.failed,{part:'ideas',reason:'no_time'})
})

// The run of 1 stored video, with a row, a storage and a voice account that only exist in the test.
const jpeg=Buffer.from([0xff,0xd8,1,2,3])
const fresh=(over:Partial<RunRow>&{meta?:Record<string,unknown>}={}):RunRow=>{const {meta,...rest}=over;return {id,title:'Reel',liked:'die Figuren',voice:'Wahrnehmung',language:'es',duration:108.6,frames:109,analysis:{video:false,range:null,listen:false,startedAt:null,heard:null,transcript:[],...meta},input_tokens:null,output_tokens:null,...rest}}
function world(o:{row:RunRow;ground?:Ground|null;taken?:boolean;heard?:TranscriptLine[]|null|Error;sheets?:Buffer[]|Error;failSave?:(patch:RowPatch,n:number)=>boolean}){
 const log:string[]=[],saves:RowPatch[]=[],calls:string[]=[]
 // What the row would hold after every write, the way the database keeps it.
 const stored:{status:string;analysis:unknown;model?:string;input_tokens:number|null;output_tokens:number|null}={status:'failed',analysis:o.row.analysis,input_tokens:o.row.input_tokens,output_tokens:o.row.output_tokens}
 const io:RunIO={
  take:async analysis=>{calls.push('take');if(o.taken===false)return false;stored.status='analysing';stored.analysis=JSON.parse(JSON.stringify(analysis));return true},
  save:async patch=>{calls.push('save');saves.push(patch);if(o.failSave?.(patch,saves.length))throw new Error('database_down');const {analysis,...rest}=patch;Object.assign(stored,rest);if(analysis)stored.analysis=JSON.parse(JSON.stringify(analysis))},
  sheets:async()=>{calls.push('sheets');if(o.sheets instanceof Error)throw o.sheets;return o.sheets??[jpeg]},
  listen:async within=>{calls.push('listen:'+within);if(o.heard instanceof Error)throw o.heard;return o.heard??null},
  ground:async()=>o.ground===undefined?G:o.ground,
 }
 return {io,log,saves,calls,stored,write:(line:string)=>{log.push(line)}}
}
const said:TranscriptLine[]=[{at:1,end:2,speaker:'0',text:'vor dem Film'},{at:12,end:14,speaker:'0',text:'¿Por qué no tiene visitas?'},{at:60,end:62,speaker:'1',text:'Fui yo.'},{at:120,end:121,speaker:'0',text:'nach dem Film'}]
test('a run writes down every finished part, and what it stores reads back as the page shows it',async()=>{
 const w=world({row:fresh()}),{provider,asked}=scripted(B,I)
 const r=await runRow({row:fresh(),io:w.io,provider,arrived:Date.now(),log:w.write})
 assert.deepEqual(r,{id,status:'ready',heard:null,ideas:3});assert.deepEqual(w.calls,['take','sheets','save','save']);assert.equal(asked[0].images?.[0].base64,jpeg.toString('base64'))
 // 1st the breakdown alone, so the page can show it while the ideas are written; then everything.
 assert.equal(w.saves[0].status,undefined);assert.equal(readAnalysis(w.saves[0].analysis)?.ideas.length,0);assert.equal(readAnalysis(w.saves[0].analysis)?.summary,'s')
 assert.equal(w.saves[1].status,'ready');assert.deepEqual([w.saves[1].input_tokens,w.saves[1].output_tokens,w.saves[1].model],[200,100,'m'])
 const shown=readAnalysis(w.stored.analysis)!;assert.equal(shown.ideas.length,3);assert.deepEqual(shown.whyItWorks,[{text:'p',at:14}]);assert.equal(shown.takeaways[0].text,'r');assert.equal(shown.video,false);assert.ok(shown.startedAt);assert.deepEqual(w.log,[])
 assert.deepEqual(readAnalysis(JSON.parse(JSON.stringify(shown))),shown)
})
test('a row that cannot be taken because the database does not answer ends as failed',async()=>{
 const w=world({row:fresh()});w.io.take=async()=>{throw new Error('database_down')}
 const {provider,asked}=scripted(B,I)
 assert.equal((await runRow({row:fresh(),io:w.io,provider,arrived:Date.now(),log:w.write})).status,'failed');assert.equal(asked.length,0);assert.equal(w.stored.status,'failed');assert.deepEqual(w.log,['inspiration run failed database_down'])
})
test('a row another request already runs is left alone',async()=>{
 const w=world({row:fresh(),taken:false}),{provider,asked}=scripted(B,I)
 assert.deepEqual(await runRow({row:fresh(),io:w.io,provider,arrived:Date.now(),log:w.write}),{id,status:'analysing',heard:null,ideas:0});assert.deepEqual(w.calls,['take']);assert.equal(asked.length,0)
})
test('the sound is listened to once, kept to the marked part, and written down before the model is asked',async()=>{
 const row=fresh({meta:{video:true,listen:true,range:[10,100]}}),w=world({row,heard:said}),{provider,asked}=scripted(B,I)
 const r=await runRow({row,io:w.io,provider,arrived:Date.now(),log:w.write})
 assert.equal(r.heard,'yes');assert.deepEqual(w.calls,['take','sheets','listen:'+LISTEN_WITHIN_MS,'save','save','save'])
 assert.deepEqual(readMeta(w.saves[0].analysis).transcript.map(l=>l.text),['¿Por qué no tiene visitas?','Fui yo.']);assert.equal(readMeta(w.saves[0].analysis).heard,'yes')
 assert.match(asked[0].prompt,/\[12s 0\] ¿Por qué no tiene visitas\?/);assert.ok(!/vor dem Film|nach dem Film/.test(asked[0].prompt));assert.match(asked[0].prompt,/starts at second 10 and ends at second 100/)
 const shown=readAnalysis(w.stored.analysis)!;assert.equal(shown.transcript.length,2);assert.deepEqual(shown.range,[10,100]);assert.equal(shown.heard,'yes');assert.equal(shown.listen,true)
 // A later try of the same row does not listen, and pay, again.
 const again=world({row:{...row,analysis:packAnalysis(readMeta(w.saves[0].analysis),null,[])},heard:new Error('must not be called')}),second=scripted(B,I)
 const r2=await runRow({row:{...row,analysis:packAnalysis(readMeta(w.saves[0].analysis),null,[])},io:again.io,provider:second.provider,arrived:Date.now(),log:again.write})
 assert.equal(r2.status,'ready');assert.ok(!again.calls.some(c=>c.startsWith('listen')));assert.match(second.asked[0].prompt,/Fui yo\./);assert.equal(readAnalysis(again.stored.analysis)?.transcript.length,2)
})
test('when listening is not possible or fails, the pictures are analysed alone and the page can say so',async()=>{
 const row=fresh({meta:{video:true,listen:true}})
 // No voice account: nothing is known about the sound, so a later try may listen.
 const none=world({row,heard:null}),a=scripted(B,I),r=await runRow({row,io:none.io,provider:a.provider,arrived:Date.now(),log:none.write})
 assert.deepEqual([r.status,r.heard],['ready',null]);assert.match(a.asked[0].system,/you have no audio/);assert.deepEqual(none.log,[])
 // The voice account refuses or takes too long.
 const broken=world({row,heard:new Error('elevenlabs_failed')}),b=scripted(B,I),r2=await runRow({row,io:broken.io,provider:b.provider,arrived:Date.now(),log:broken.write})
 assert.deepEqual([r2.status,r2.heard,r2.ideas],['ready','failed',3]);assert.equal(readAnalysis(broken.stored.analysis)?.heard,'failed');assert.deepEqual(broken.log,['inspiration transcript failed elevenlabs_failed'])
 // Listened, and nobody speaks.
 const silent=world({row,heard:[]}),c=scripted(B,I),r3=await runRow({row,io:silent.io,provider:c.provider,arrived:Date.now(),log:silent.write})
 assert.deepEqual([r3.status,r3.heard],['ready','no'])
 // Not wanted, or no stored film: never asked for.
 for(const meta of [{video:true,listen:false},{video:false,listen:true}]){const w=world({row:fresh({meta}),heard:new Error('must not be called')}),s=scripted(B,I);assert.equal((await runRow({row:fresh({meta}),io:w.io,provider:s.provider,arrived:Date.now(),log:w.write})).status,'ready');assert.ok(!w.calls.some(c=>c.startsWith('listen')))}
})
test('a failed breakdown is said, costs are added to what earlier tries spent, and the next try starts over',async()=>{
 const row=fresh({input_tokens:500,output_tokens:70}),w=world({row}),{provider}=scripted(cut(),cut())
 const r=await runRow({row,io:w.io,provider,arrived:Date.now(),log:w.write})
 assert.deepEqual(r,{id,status:'failed',heard:null,ideas:0});assert.equal(w.stored.status,'failed');assert.deepEqual([w.stored.input_tokens,w.stored.output_tokens],[2500,18070]);assert.equal(readAnalysis(w.stored.analysis),null);assert.deepEqual(w.log,['inspiration breakdown failed model_output_truncated'])
 // The same row, as it now is: everything runs again and the costs keep adding up.
 const next={...row,analysis:w.stored.analysis,input_tokens:w.stored.input_tokens,output_tokens:w.stored.output_tokens},w2=world({row:next}),ok=scripted(B,I)
 const r2=await runRow({row:next,io:w2.io,provider:ok.provider,arrived:Date.now(),log:w2.write})
 assert.equal(r2.status,'ready');assert.deepEqual([w2.stored.input_tokens,w2.stored.output_tokens],[2700,18170]);assert.equal(readAnalysis(w2.stored.analysis)?.ideas.length,3)
})
test('with the breakdown already there, only the ideas are written: no pictures, no listening',async()=>{
 const first=world({row:fresh({meta:{video:true,listen:true}}),heard:said}),a=scripted(B,cut(),cut())
 const r=await runRow({row:fresh({meta:{video:true,listen:true}}),io:first.io,provider:a.provider,arrived:Date.now(),log:first.write})
 // The run counts as done: the breakdown is there, the ideas wait for 1 more tap.
 assert.deepEqual([r.status,r.ideas],['ready',0]);assert.equal(first.stored.status,'ready');assert.equal(readAnalysis(first.stored.analysis)?.summary,'s');assert.deepEqual(first.log,['inspiration ideas failed model_output_truncated'])
 const row={...fresh(),analysis:first.stored.analysis,input_tokens:first.stored.input_tokens,output_tokens:first.stored.output_tokens}
 const w=world({row,heard:new Error('must not be called'),sheets:new Error('must not be called')}),b=scripted(I)
 const r2=await runRow({row,io:w.io,provider:b.provider,arrived:Date.now(),log:w.write})
 assert.deepEqual([r2.status,r2.ideas,r2.heard],['ready',3,'yes']);assert.deepEqual(w.calls,['take','save']);assert.equal(b.asked.length,1);assert.equal(b.asked[0].images,undefined)
 const shown=readAnalysis(w.stored.analysis)!;assert.equal(shown.ideas.length,3);assert.equal(shown.summary,'s');assert.deepEqual(shown.transcript.map(l=>l.at),[1,12,60]);assert.equal(shown.heard,'yes');assert.deepEqual(w.log,[])
 // While the ideas are being written the row shows the breakdown, not an empty card.
 assert.equal(readAnalysis((w.saves[0].analysis))?.summary,'s')
})
test('missing pictures or a database that does not answer end the run as failed, never as a crash',async()=>{
 const gone=world({row:fresh(),sheets:new Error('sheet_missing')}),a=scripted(B,I)
 assert.equal((await runRow({row:fresh(),io:gone.io,provider:a.provider,arrived:Date.now(),log:gone.write})).status,'failed');assert.equal(a.asked.length,0);assert.equal(gone.stored.status,'failed');assert.deepEqual(gone.log,['inspiration run failed sheet_missing'])
 // The last write fails: the run says failed, and the breakdown written down before is still there for the next try.
 const down=world({row:fresh(),failSave:(patch)=>patch.status==='ready'}),b=scripted(B,I)
 const r=await runRow({row:fresh(),io:down.io,provider:b.provider,arrived:Date.now(),log:down.write})
 assert.equal(r.status,'failed');assert.equal(down.stored.status,'failed');assert.equal(readAnalysis(down.stored.analysis)?.summary,'s');assert.deepEqual(down.log,['inspiration run failed database_down'])
 // Nothing can be written at all: still an answer, not a crash.
 const dead=world({row:fresh(),failSave:()=>true}),c=scripted(B,I)
 assert.equal((await runRow({row:fresh(),io:dead.io,provider:c.provider,arrived:Date.now(),log:dead.write})).status,'failed')
})
test('the failed video from before this change starts again with what its row holds',async()=>{
 // That row only says that the film was stored. 75 frames of a longer recording: the marked part was not kept.
 const row:RunRow={id,title:'ScreenRecording 12 01 2026 18 09 33 1',liked:'',voice:'Wahrnehmung',language:'es',duration:141.2,frames:75,analysis:{video:true},input_tokens:null,output_tokens:null}
 const w=world({row,heard:said}),{provider,asked}=scripted(B,I)
 const r=await runRow({row,io:w.io,provider,arrived:Date.now(),log:w.write})
 assert.deepEqual(r,{id,status:'ready',heard:'yes',ideas:3});assert.ok(w.calls.includes('listen:'+LISTEN_WITHIN_MS))
 assert.match(asked[0].prompt,/runs about 75 seconds/);assert.match(asked[0].prompt,/only the part of this file that is the film/);assert.match(asked[0].system,/Answer in Spanish/)
 const shown=readAnalysis(w.stored.analysis)!;assert.equal(shown.video,true);assert.equal(shown.ideas.length,3);assert.equal(shown.range,null)
})
test('a run plans its time from the moment its request arrived',async()=>{
 // The request arrived long ago (slow storage, slow listening): the breakdown is still written, the ideas are left for the next tap.
 let t=1_000_000;const w=world({row:fresh()}),s=scripted(B,I)
 const provider:AIProvider={stream:async(q,on)=>{t+=30_000;return s.provider.stream(q,on)}}
 const r=await runRow({row:fresh(),io:w.io,provider,arrived:t-(RUN_BUDGET_MS-QUESTION_NEEDS_MS.breakdown.first-1_000),now:()=>t,log:w.write})
 assert.deepEqual([r.status,r.ideas],['ready',0]);assert.equal(s.asked.length,1);assert.deepEqual(w.log,['inspiration ideas failed no_time']);assert.equal(readAnalysis(w.stored.analysis)?.summary,'s')
 // So late that not even the breakdown can be started: nothing is spent.
 const late=world({row:fresh()}),none=scripted(B,I)
 const r2=await runRow({row:fresh(),io:late.io,provider:none.provider,arrived:t-RUN_BUDGET_MS,now:()=>t,log:late.write})
 assert.equal(r2.status,'failed');assert.equal(none.asked.length,0);assert.deepEqual(late.log,['inspiration breakdown failed no_time'])
})

test('without a brand no ideas are written, and nothing is spent on them',async()=>{
 const {provider,asked,pitched}=scripted(B,I),r=await runAnalysis({provider,input,images})
 assert.equal(asked.length,1);assert.equal(pitched.length,0);assert.equal(r.breakdown?.summary,'s');assert.deepEqual(r.failed,{part:'ideas',reason:'no_brand'});assert.deepEqual(r.usage,{input:100,output:50})
 const w=world({row:fresh(),ground:null}),s=scripted(B,I),row=await runRow({row:fresh(),io:w.io,provider:s.provider,arrived:Date.now(),log:w.write})
 assert.deepEqual([row.status,row.ideas,row.missing],['ready',0,'no_brand']);assert.equal(readAnalysis(w.stored.analysis)?.summary,'s')
})
test('the pitches go to the judge, and when pitching fails the ideas are written directly',async()=>{
 const a=scripted(B,I),r=await runAnalysis({ground:G,provider:a.provider,input,images})
 assert.equal(a.pitched.length,1);assert.equal(a.pitched[0].images,undefined);assert.match(a.asked[1].prompt,/THE PITCHES TO JUDGE:\n1\. \[Reptilienhirn\] Die Kiste/);assert.equal(r.ideas.length,3)
 pitching=true
 try{
  const b=scripted(B,new Error('overloaded'),new Error('overloaded'),I),r2=await runAnalysis({ground:G,provider:b.provider,input,images})
  assert.equal(b.asked.length,4);assert.match(b.asked[3].system,/exactly 3 ideas, each from a different one/);assert.ok(!/PITCHES/.test(b.asked[3].prompt));assert.equal(r2.failed,null);assert.equal(r2.ideas.length,3)
 }finally{pitching=false}
 // More than 3 written out: the page keeps 3.
 const five=JSON.stringify({ideas:[idea,idea,idea,idea,idea]}),c=scripted(B,five);assert.equal((await runAnalysis({ground:G,provider:c.provider,input,images})).ideas.length,3)
})
test('ideas can be written anew, and the ones that are there stay until new ones exist',async()=>{
 const first=world({row:fresh()}),a=scripted(B,I);await runRow({row:fresh(),io:first.io,provider:a.provider,arrived:Date.now(),log:first.write})
 const row={...fresh(),analysis:first.stored.analysis,input_tokens:first.stored.input_tokens,output_tokens:first.stored.output_tokens}
 const fresher=JSON.stringify({ideas:[{...idea,mind:'Reptilienhirn',title:'Neu 1'},{...idea,title:'Neu 2'},{...idea,title:'Neu 3'}]})
 const w=world({row,sheets:new Error('must not be called')}),b=scripted(fresher),r=await runRow({row,io:w.io,provider:b.provider,arrived:Date.now(),rewrite:true,log:w.write})
 assert.deepEqual([r.status,r.ideas,r.missing],['ready',3,undefined]);assert.deepEqual(readAnalysis(w.stored.analysis)?.ideas.map(i=>[i.title,i.mind]),[['Neu 1','Reptilienhirn'],['Neu 2',''],['Neu 3','']])
 // While the new ones are written, the page still shows the old ones.
 assert.equal(readAnalysis(JSON.parse(JSON.stringify(first.stored.analysis)))?.ideas[0].title,'Das Etikett')
 const failing=world({row}),c=scripted(cut(),cut()),r2=await runRow({row,io:failing.io,provider:c.provider,arrived:Date.now(),rewrite:true,log:failing.write})
 assert.deepEqual([r2.status,r2.ideas,r2.missing],['ready',3,'model_output_truncated']);assert.equal(readAnalysis(failing.stored.analysis)?.ideas[0].title,'Das Etikett')
 // And without a brand a rewrite changes nothing and says why.
 const none=world({row,ground:null}),d=scripted(I),r3=await runRow({row,io:none.io,provider:d.provider,arrived:Date.now(),rewrite:true,log:none.write})
 assert.deepEqual([r3.ideas,r3.missing],[3,'no_brand']);assert.equal(d.asked.length,0)
})

test('a video comes with 2 to 3 proposed categories, and the film maker’s own are offered first',async()=>{
 assert.deepEqual(readBreakdown({...deep,categories:['Duell',' Duell ','Richter-Format','x'.repeat(90),'5.',7]}).categories,['Duell','Richter-Format','x'.repeat(40)]);assert.deepEqual(readBreakdown(deep).categories,[])
 assert.match(breakdownPrompt(input).system,/"categories": 2 to 3 names/);assert.ok(!/own categories fits/.test(breakdownPrompt(input).system));assert.match(breakdownPrompt({...input,categories:['Duelle']}).system,/use it exactly as written: "Duelle"/)
 // Stored and read back with the rest.
 const w=world({row:fresh()});w.io.categories=async()=>['Duelle']
 const a=scripted(JSON.stringify({...deep,categories:['Duelle','Richter']}),I);await runRow({row:fresh(),io:w.io,provider:a.provider,arrived:Date.now(),log:w.write})
 assert.match(a.asked[0].system,/"Duelle"/);assert.deepEqual(readAnalysis(w.stored.analysis)?.categories,['Duelle','Richter'])
 // A video taken apart earlier gets its proposals when its ideas are written anew.
 const old=world({row:fresh()}),b=scripted(B,I);await runRow({row:fresh(),io:old.io,provider:b.provider,arrived:Date.now(),log:old.write})
 assert.deepEqual(readAnalysis(old.stored.analysis)?.categories,[])
 const row={...fresh(),analysis:old.stored.analysis},again=world({row}),c=scripted(JSON.stringify({categories:['Duell','Zwei Stimmen'],ideas:[idea,idea,idea]}))
 await runRow({row,io:again.io,provider:c.provider,arrived:Date.now(),rewrite:true,log:again.write})
 assert.deepEqual(readAnalysis(again.stored.analysis)?.categories,['Duell','Zwei Stimmen']);assert.equal(readAnalysis(again.stored.analysis)?.ideas.length,3)
})

test('an idea taken into the writing step fills every field of the template',()=>{
 const fields=['Describe the building, interior, resort, product, development, etc.','Write your idea, even if it is only 1 to 3 sentences.','Architecture / interior design / atmosphere / lifestyle / product / other','Describe any renders, images, characters, assets, locations or other visuals I already have.','Cinematic / emotional / luxury / mysterious / peaceful / energetic / etc.','Example: 60 seconds / 2 minutes / 5 minutes']
 const v=ideaFields({...idea,mind:'',from:[],firstShots:['Nah: ein Zettel.']},fields)
 assert.deepEqual(Object.keys(v),fields);assert.ok(Object.values(v).every(x=>x.trim().length>0),'no field stays empty')
 assert.match(v[fields[0]],/^Das Etikett\n\nEin Zettel klebt/);assert.match(v[fields[1]],/1\. Nah: ein Zettel\./);assert.match(v[fields[2]],/short-form social video/);assert.match(v[fields[3]],/Etikett: das Urteil anderer/);assert.match(v[fields[3]],/Ein Archiv bei Nacht/);assert.match(v[fields[4]],/Provocative/);assert.match(v[fields[5]],/30 seconds/)
 // A template with other fields: what nothing fits gets the whole idea.
 assert.match(ideaFields({...idea,mind:'',from:[],firstShots:[]},['IDEE','Sonstiges'])['Sonstiges'],/^Das Etikett/)
})

test('a place comes empty and a prop alone, so every shot can build on them',async()=>{
 const {worldPrompt}=await import('../lib/world-prompt')
 const place=worldPrompt('location','Archiv','Ein Archiv bei Nacht.'),prop=worldPrompt('prop','Zettel','Ein gelber Zettel.')
 assert.match(place,/"Archiv": Ein Archiv bei Nacht\./);assert.match(place,/No people/);assert.match(prop,/Only this one object/);assert.match(prop,/"Zettel": Ein gelber Zettel\./)
})

test('the run in one go fills later steps from earlier ones and stops where it would have to guess',async()=>{
 const {chainValues}=await import('../lib/idea-chain')
 assert.deepEqual(chainValues([],{}),{})
 assert.deepEqual(chainValues(['NUMBER'],{recommendation:3}),{NUMBER:'3'})
 assert.deepEqual(chainValues(['PASTE APPROVED SCRIPT HERE'],{script:'INT. ARCHIV'}),{'PASTE APPROVED SCRIPT HERE':'INT. ARCHIV'})
 assert.equal(chainValues(['NUMBER'],{}),null,'no recommendation: stop');assert.equal(chainValues(['Brand colours'],{recommendation:1,script:'x'}),null,'an unknown field: stop')
})

test('a writing step reads the answer even when the model adds a fence or a sentence around it',async()=>{
 const {firstJson,parseStageOutput}=await import('../lib/stage-contract')
 const obj='{"text":"Sie sagt \\"}\\" und {geht}.","n":{"a":1}}'
 for(const around of [obj,'```json\n'+obj+'\n```','```json\n'+obj+'\n```\n\nNote: I chose direction 2.','Here it is:\n'+obj+'\nDone.'])assert.equal(firstJson(around),obj)
 assert.equal(parseStageOutput(2,'```json\n{"text":"Treatment"}\n```\nHope this helps.').text,'Treatment')
 assert.throws(()=>parseStageOutput(2,'{"text":"cut off'),'an answer that ends inside the object still fails')
})

test('every writing step is held to the length, format and 1 language of its project',async()=>{
 const {projectFrame}=await import('../lib/ai/stage-runner')
 const f=projectFrame(30,'9:16');assert.match(f,/30 seconds long/);assert.match(f,/must not exceed 33 seconds/);assert.match(f,/framed 9:16/);assert.match(f,/Never mix languages/)
 assert.doesNotMatch(projectFrame(null,null),/seconds long|framed/)
})

test('a film gets 1 video block per scene of its shot plan',async()=>{
 const {sceneBlocks}=await import('../lib/scene-blocks')
 const shots=[1,1,1,2,2,3,3,3,3].map((act,i)=>({no:i+1,act}))
 assert.deepEqual(sceneBlocks(shots),[{position:1,shot_from:1,shot_to:3},{position:2,shot_from:4,shot_to:5},{position:3,shot_from:6,shot_to:9}])
 assert.deepEqual(sceneBlocks([]),[]);assert.deepEqual(sceneBlocks([{no:2,act:1},{no:1,act:1},{no:4,act:1}]),[{position:1,shot_from:1,shot_to:2},{position:2,shot_from:4,shot_to:4}],'a gap in the numbering starts a new block')
})

test('a voice speaks only the words of a line, never who speaks it or the notes for the cut',async()=>{
 const {voiceText}=await import('../lib/buzzy/voice-contracts')
 assert.equal(voiceText('EXTENDED EXPERT (V.O.): «No defiendas el retraso. Llámalo hoy y dile primero qué vas a hacer.»'),'No defiendas el retraso. Llámalo hoy y dile primero qué vas a hacer.')
 assert.equal(voiceText('TEAM MEMBER: «Un cliente está furioso. El envío va tarde y amenaza con cancelar.»'),'Un cliente está furioso. El envío va tarde y amenaza con cancelar.')
 assert.equal(voiceText('«Lo que él sabe no tiene por qué depender de su cuerpo.» (voiceover, also shown as on-screen text in post)'),'Lo que él sabe no tiene por qué depender de su cuerpo.')
 assert.equal(voiceText('ELENA: I kept the table set. (softly)'),'I kept the table set.');assert.equal(voiceText('Optional closing voiceover: "Some tables stay set."'),'Some tables stay set.')
 assert.equal(voiceText('Sie sagt nichts: sie geht.'),'Sie sagt nichts: sie geht.','a sentence with a colon is not mistaken for a speaker label')
})

test('a short version gets blocks for the picked shots only',async()=>{
 const {pickedBlocks}=await import('../lib/scene-blocks')
 const have=Array.from({length:38},(_,i)=>i+1)
 assert.deepEqual(pickedBlocks('3, 5, 7-9, 18, 21, 23, 25, 27, 30, 38',have)?.map(b=>[b.shot_from,b.shot_to]),[[3,3],[5,5],[7,9],[18,18],[21,21],[23,23],[25,25],[27,27],[30,30],[38,38]])
 assert.deepEqual(pickedBlocks('9 8 7;40',have)?.map(b=>[b.position,b.shot_from,b.shot_to]),[[1,7,9]],'order, separators and a number the film lacks do not matter')
 assert.equal(pickedBlocks('abc, 99',have),null)
})

test('a short film for a feed is written by reel rules, a long film is not',async()=>{
 const {projectFrame}=await import('../lib/ai/stage-runner')
 const reel=projectFrame(30,'9:16');assert.match(reel,/first 2 seconds are the hook/);assert.match(reel,/No shot is longer than 3 seconds/);assert.match(reel,/at most 12 shots/);assert.match(reel,/No establishing shots/)
 assert.doesNotMatch(projectFrame(90,'16:9'),/hook|No shot is longer/)
})
