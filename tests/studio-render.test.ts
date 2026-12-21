import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cameraPlan, suggestedRig } from '../lib/previs'
import { movieProfile, movieSizes } from '../lib/studio-quality'

test('browser and camera plan agree on MP4 profile for each aspect ratio', () => {
  for (const [i,size] of movieSizes.entries()) {
    const [w,h]=[[432,768],[720,1280],[1080,1920]][i]
    const square=[432,720,1080][i]
    for(const [width,height] of [[w,h],[h,w],[square,square]]) {
      const profile=movieProfile(size,width/height)
      assert.equal(profile.width,width)
      assert.equal(profile.height,height)
    }
    assert.equal(cameraPlan([],[],'9:16',size).previewSize,size)
  }
})

test('Blender renderer validates the preview and refuses to replace it', {
  skip: process.env.RUN_BLENDER_TEST !== '1',
}, () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-'))
  try {
    const input = join(dir,'test plan.json')
    const output = join(dir,'test film.mp4')
    const shot = {no:1,id:'1',size:'wide',angle:'low',move:'push',action:'',reference:null,dur:.125}
    writeFileSync(input, JSON.stringify(cameraPlan([shot],[suggestedRig(shot)],'16:9','draft')))
    const render = () => execFileSync('python3',['scripts/render-previs.py',input,output],{stdio:'pipe'})
    assert.match(render().toString(), /768x432 .*3 frames/)
    const video = readFileSync(output)
    assert.equal(video.toString('ascii',4,8),'ftyp')
    assert.throws(render,/new MP4 output path/)
    assert.deepEqual(readFileSync(output),video)
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})
