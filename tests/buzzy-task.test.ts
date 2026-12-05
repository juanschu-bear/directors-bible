import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {normalizeTask} from '../lib/buzzy/contracts'
test('real Buzzy get_task answer becomes a completed image task',()=>{
 const t=normalizeTask(JSON.parse(readFileSync('docs/buzzy_get_task_2026-11-29.json','utf8')))
 assert.equal(t.status,'completed');assert.equal(t.content_type,'image/png');assert.ok(t.url?.startsWith('https://res-prod.buzzy.now/'))
 assert.equal(normalizeTask({task_id:'a',state:'TASK_STATE_RUNNING',resources:[]}).status,'running')
 assert.equal(normalizeTask({task_id:'a',state:'TASK_STATE_FAILED',resources:[]}).status,'failed')
})
