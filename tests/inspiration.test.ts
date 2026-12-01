import {test} from 'node:test'
import assert from 'node:assert/strict'
import {analysisPrompt,ideaText,inspirationRequest,parseAnalysis} from '../lib/inspiration-shared'
const id='6a4f3c0e-2f1b-4e0a-9a54-0f6f4f1f2a11'
const idea={title:'Das Etikett',hook:'Ein Zettel klebt an deiner Stirn.',concept:'Du befragst die Figuren.',figures:[{name:'Etikett',stands:'das Urteil anderer'}],resolution:'Die Wahrnehmung saß die ganze Zeit daneben.',world:'Ein Archiv bei Nacht.'}
const full={summary:'s',whyItWorks:['a'],structure:[{at:'0:00',what:'x'}],figures:'f',world:'w',captions:'c',rhythm:'r',takeaways:['t'],ideas:[idea,idea,idea]}
test('a shared video arrives as a few contact sheets, never as a film',()=>{
 const ok={projectId:id,title:'Reel',language:'de',duration:108.6,frames:72,sheets:['/9j/AAAA']}
 assert.equal(inspirationRequest.parse(ok).voice,'');assert.throws(()=>inspirationRequest.parse({...ok,sheets:[]}));assert.throws(()=>inspirationRequest.parse({...ok,sheets:Array(5).fill('/9j/AAAA')}))
 assert.throws(()=>inspirationRequest.parse({...ok,sheets:['not base64 !']}));assert.throws(()=>inspirationRequest.parse({...ok,language:'fr'}));assert.throws(()=>inspirationRequest.parse({...ok,userId:id}))
})
test('the answer is read as 1 object even inside a code fence, and refused when a part is missing',()=>{
 assert.equal(parseAnalysis('```json\n'+JSON.stringify(full)+'\n```').ideas.length,3)
 assert.throws(()=>parseAnalysis('sorry'));assert.throws(()=>parseAnalysis(JSON.stringify({...full,ideas:[]})));assert.throws(()=>parseAnalysis(JSON.stringify({...full,takeaways:undefined})))
})
test('an idea becomes the text of the first writing step',()=>{
 const text=ideaText(idea);assert.match(text,/^Das Etikett\n\nEin Zettel/);assert.match(text,/- Etikett: das Urteil anderer/);assert.ok(!/\n\n\n/.test(text))
})
test('the brief asks for inspiration in the user\u2019s own voice and forbids a rebuild',()=>{
 const p=analysisPrompt({title:'Reel',liked:'die Figuren',voice:'Wahrnehmung statt Interpretation',language:'es',duration:108.6,frames:72})
 assert.match(p.system,/INSPIRATION, never a template/);assert.match(p.system,/Never reuse the admired video/);assert.match(p.system,/Answer in Spanish/);assert.match(p.system,/Do not name or guess the identity/)
 assert.match(p.prompt,/Wahrnehmung statt Interpretation/);assert.match(p.prompt,/72 still frames/)
})
