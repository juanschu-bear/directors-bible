import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plannerExcerpt, csvCell, parseShotNumbers } from '../lib/exports'
import { imageExtension, uploadTarget } from '../lib/upload-validation'
import shots from '../data/shots.json'
import rules from '../data/bible-rules.json'
test('D13 excerpt uses film order and all required source fields', () => {
  const output = plannerExcerpt(shots.slice(0,4).reverse())
  assert.ok(output.startsWith('Shot 1\n'))
  for (const shot of shots.slice(0,4)) for (const value of [shot.size,shot.angle,shot.move,shot.desc,shot.action,shot.purpose,shot.attach]) assert.ok(output.includes(value))
  assert.equal((output.match(/^Shot \d/gm) ?? []).length,4)
  assert.ok(output.includes('Duration: 1.5 s'))
})
test('shot selection rejects malformed, negative, zero and unsafe numbers', () => {
  assert.deepEqual(parseShotNumbers('4,1,2,1'),[1,2,4])
  for(const input of [null,'','0','-1','1-4','1,','1.5','9007199254740993']) assert.throws(()=>parseShotNumbers(input))
})
test('CSV quotes delimiters, line breaks and formulas safely', () => {
  assert.equal(csvCell('a,"b"\nc'),'"a,""b""\nc"')
  for(const value of ['=1+1',' +SUM(A1)','-1','@SUM(A1)','\ttext']) assert.ok(csvCell(value).startsWith('"\''))
})
test('image validation rejects MIME spoofing and ambiguous targets', () => {
  assert.equal(imageExtension(new Uint8Array([137,80,78,71,13,10,26,10]),'image/png'),'png')
  assert.throws(()=>imageExtension(new TextEncoder().encode('<svg/>'),'image/png'))
  assert.throws(()=>imageExtension(new Uint8Array([255,216,255]),'image/svg+xml'))
  assert.throws(()=>uploadTarget.parse({}))
  assert.throws(()=>uploadTarget.parse({shotId:crypto.randomUUID(),assetViewId:crypto.randomUUID()}))
})
test('approved import has 31 unique shots, 90.5 seconds and 12 rules', () => {
  assert.equal(shots.length,31); assert.equal(new Set(shots.map(s=>s.no)).size,31)
  assert.equal(shots.reduce((sum,s)=>sum+s.dur,0),90.5); assert.equal(rules.length,12)
})
