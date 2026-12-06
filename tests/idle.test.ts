import {test} from 'node:test'
import assert from 'node:assert/strict'
import {idleRanges,idleNote,IDLE_FLOOR} from '../lib/supervisor/idle'
test('frozen seconds are found and joined into ranges, moving seconds pass',()=>{
 assert.deepEqual(idleRanges([2.1,0.04,0.05,1.2,0,3]),[{from:1,to:3},{from:4,to:5}])
 assert.deepEqual(idleRanges([1.4,0.3,2.9]),[])
 assert.deepEqual(idleRanges([]),[])
 assert.ok(IDLE_FLOOR>0.06&&IDLE_FLOOR<0.6)
 assert.equal(idleNote([]),'Movement in every second.')
 assert.ok(idleNote([{from:1,to:3},{from:4,to:5}]).includes('seconds 1 to 3, second 4'))
})
