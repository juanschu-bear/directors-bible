import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cameraPlan, suggestedRig } from '../lib/previs'

test('Blender renderer validates the preview and refuses to replace it', {
  skip: process.env.RUN_BLENDER_TEST !== '1',
}, () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-'))
  try {
    const input = join(dir,'test plan.json')
    const output = join(dir,'test film.mp4')
    const shot = {no:1,id:'1',size:'wide',angle:'low',move:'push',action:'',reference:null,dur:.125}
    writeFileSync(input, JSON.stringify(cameraPlan([shot],[suggestedRig(shot)],'16:9')))
    const render = () => execFileSync('python3',['scripts/render-previs.py',input,output],{stdio:'pipe'})
    assert.match(render().toString(), /3 frames/)
    const video = readFileSync(output)
    assert.equal(video.toString('ascii',4,8),'ftyp')
    assert.throws(render,/new MP4 output path/)
    assert.deepEqual(readFileSync(output),video)
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})
