import {test} from 'node:test'
import assert from 'node:assert/strict'
import {normalizeVerdict} from '../lib/supervisor/contract'
const rules=[{id:'chairs',name:'Chairs',category:'design',severity:'blocker',check_text:'Four legs'},{id:'likeness',name:'Likeness',category:'character',severity:'blocker',check_text:'Resemblance'}]
test('supervisor fails missing/unclear blockers and never lets likeness decide',()=>{
 const v={verdict:'pass',checks:[{ruleId:'chairs',result:'unclear',note:'Hidden'},{ruleId:'likeness',result:'pass',note:'Hint'}],promptFix:''}
 assert.equal(normalizeVerdict(v,rules).verdict,'fix')
 v.checks[0].result='pass';v.checks[1].result='fail';assert.equal(normalizeVerdict(v,rules).verdict,'pass')
 v.checks=[];assert.equal(normalizeVerdict(v,rules).verdict,'fix')
})
test('supervisor rejects duplicate assessments',()=>{assert.throws(()=>normalizeVerdict({verdict:'pass',checks:[{ruleId:'chairs',result:'pass',note:''},{ruleId:'chairs',result:'fail',note:''}],promptFix:''},rules))})

import recording from './fixtures/supervisor-recording.json'
test('recorded live vision response reports unclear instead of inventing unseen content',()=>{const v=normalizeVerdict(JSON.parse(recording.result.text),[{id:'composition',name:'Composition',category:'composition',severity:'blocker',check_text:'Chair closeup'}]);assert.equal(v.verdict,'fix');assert.equal(v.checks[0].result,'unclear')})

test('supervisor maps an answer by rule name back to the rule id',()=>{const v=normalizeVerdict({verdict:'pass',checks:[{ruleId:'Chairs',result:'pass',note:'ok'},{ruleId:'likeness',result:'pass',note:''}],promptFix:''},rules);assert.equal(v.checks.find(c=>c.ruleId==='chairs')?.result,'pass');assert.equal(v.verdict,'pass')})
