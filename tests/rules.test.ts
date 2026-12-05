import {test} from 'node:test'
import assert from 'node:assert/strict'
import {appliesTo,ruleScope} from '../lib/rule-validation'
test('rule scope targets explicit shots and referenced locations/characters only',()=>{
 const shot=crypto.randomUUID(),asset=crypto.randomUUID()
 assert.equal(appliesTo({all:true},shot,[]),true)
 assert.equal(appliesTo({shots:[shot]},shot,[]),true)
 assert.equal(appliesTo({locations:[asset]},shot,[{assetId:asset,kind:'location'}]),true)
 assert.equal(appliesTo({characters:[asset]},shot,[{assetId:asset,kind:'location'}]),false)
 assert.equal(appliesTo({all:false},shot,[]),false)
 assert.throws(()=>ruleScope.parse({all:'true'}))
})
