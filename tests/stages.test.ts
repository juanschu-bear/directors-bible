import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderPrompt,extractPlaceholders,stageOutput} from '../lib/stage-contract'
import fixtures from './fixtures/stages.json'
test('placeholders cannot be empty; replacement preserves literal dollar signs',()=>{
 assert.deepEqual(extractPlaceholders('[idea] [idea] [tone]'),['idea','tone'])
 assert.throws(()=>renderPrompt('A [idea]',['idea'],{idea:' '}))
 assert.equal(renderPrompt('[idea]',['idea'],{idea:'$& test'}),'$& test')
})
test('stage schemas require five directions and ordered nonduplicate shots',()=>{
 assert.ok(stageOutput(1).parse(fixtures['1']))
 assert.throws(()=>stageOutput(1).parse({text:'x',directions:[]}))
 assert.throws(()=>stageOutput(8).parse({text:'x',shots:[]}))
 assert.ok(stageOutput(4).parse(fixtures['4']))
})
