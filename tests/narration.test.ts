import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {narrationAudioSection,narrationSection} from '../lib/narration-format'
test('Buzzy narration section only contains approved recordings',()=>{
 const line={position:1,shotFrom:1,shotTo:3,text:'A story',url:'https://example.com/audio'}
 assert.equal(narrationAudioSection([{...line,decision:'pending'}]),'')
 const text=narrationAudioSection([{...line,decision:'approved'},{...line,text:'Unapproved',decision:'rejected'}]);assert.match(text,/NARRATION/);assert.match(text,/Shots 1–3/);assert.match(text,/https:\/\/example.com/);assert.doesNotMatch(text,/Unapproved/);assert.match(text,/dialogue takes priority/)
 assert.match(narrationSection([line]),/Never put narration into a clip prompt/)
})
test('database save and runner behavior',{skip:process.env.RUN_NARRATION_DB_TEST!=='1'},()=>{const r=spawnSync(process.execPath,['--env-file=.env.local','--conditions=react-server','--import','tsx','scripts/test-narration.mts'],{encoding:'utf8'});assert.equal(r.status,0,r.stdout+r.stderr)})
