import { test } from 'node:test'
import assert from 'node:assert/strict'
import { uploadRequest, IMAGE_LIMIT, CLIP_LIMIT, validClipHeader } from '../lib/direct-upload-validation'
const shotId=crypto.randomUUID()
test('direct upload limits are per media kind and enforce exactly one target',()=>{
 assert.ok(uploadRequest.parse({kind:'still',shotId,contentType:'image/webp',size:IMAGE_LIMIT}))
 assert.ok(uploadRequest.parse({kind:'clip',blockId:shotId,contentType:'video/quicktime',size:CLIP_LIMIT}))
 for(const input of [
  {kind:'still',shotId,contentType:'image/png',size:IMAGE_LIMIT+1},
  {kind:'clip',assetViewId:shotId,contentType:'video/mp4',size:1},
  {kind:'still',shotId,blockId:shotId,contentType:'image/png',size:1},
  {kind:'clip',shotId,contentType:'image/png',size:1},
 ]) assert.throws(()=>uploadRequest.parse(input))
})
test('clip signatures reject HTML disguised as media',()=>{
 assert.equal(validClipHeader(new TextEncoder().encode('<html>bad file</html>'),'video/mp4'),false)
 assert.equal(validClipHeader(new Uint8Array([0x1a,0x45,0xdf,0xa3]),'video/webm'),true)
})
