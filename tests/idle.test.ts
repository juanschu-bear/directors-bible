import {test} from 'node:test'
import assert from 'node:assert/strict'
import {idleRanges,idleNote,IDLE_FLOOR} from '../lib/supervisor/idle'
test('frozen seconds are found and joined into ranges, moving seconds pass',()=>{
 assert.deepEqual(idleRanges([0.01,0.0002,0.0001,0.02,0,0.03]),[{from:1,to:3},{from:4,to:5}])
 assert.deepEqual(idleRanges([0.004,0.0012,0.009]),[])
 assert.deepEqual(idleRanges([]),[])
 assert.ok(IDLE_FLOOR<0.001)
 assert.equal(idleNote([]),'Movement in every second.')
 assert.ok(idleNote([{from:1,to:3},{from:4,to:5}]).includes('seconds 1 to 3, second 4'))
})
