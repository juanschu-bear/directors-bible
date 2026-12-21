import test from 'node:test'
import assert from 'node:assert/strict'
import { framing, safeAnchor, photoBounds, type Point } from '../lib/photo-motion'

test('photo camera stays inside the source and maintains the project aspect',()=>{
  for(const ratio of [9/16,1,16/9]){
    for(let i=0;i<=100;i++){
      const {x,y,w,h}=framing(1290,1713,ratio,[0,0,1],[1,1,2.1],i/100)
      assert.ok(x>=0 && y>=0 && x+w<=1290.00001 && y+h<=1713.00001)
      assert.ok(Math.abs(w/h-ratio)<1e-8)
    }
  }
})

test('foreground must expand from an interior anchor without a crossed outline',()=>{
  const square:Point[]=[[0,0],[1,0],[1,1],[0,1]]
  assert.deepEqual(safeAnchor(square),[.5,.5])
  assert.deepEqual(safeAnchor([...square].reverse(),[.2,.7]),[.2,.7])
  assert.equal(safeAnchor(square,[2,.5]),null)
  assert.equal(safeAnchor(square.slice(0,2)),null)
  assert.equal(safeAnchor([square[0],square[2],square[1],square[3]]),null)
})

test('trim paired phone bars including a home indicator, preserve ordinary photos',()=>{
  const pixels=new Uint8ClampedArray(100*200*4)
  pixels.fill(150,400*30,400*170)
  pixels.fill(255,400*196+100,400*196+300)
  assert.deepEqual(photoBounds(100,200,pixels),{top:31,height:138})
  pixels.fill(120,400*171)
  assert.deepEqual(photoBounds(100,200,pixels),{top:0,height:200})
  assert.deepEqual(photoBounds(100,140,pixels),{top:0,height:140})
})
