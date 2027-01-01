import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stageOutput} from '../lib/stage-contract'
import {matchStudioPlan} from '../lib/studio-plan'
import {cameraPlan,suggestedRig} from '../lib/previs'
import {direction} from '../lib/direction'

const shot={no:1,act:1,actName:'Reveal',actSub:'',desc:'Close-up in daylight',
  size:'Close',angle:'Eye level',move:'Push in',action:'The cap closes.',purpose:'Seal the bottle',
  dur:2,prompt:'private still prompt',attach:'private asset',vo:null}
const studio={move:'push',lens:62,height:1.75,distance:4.2,travel:.8,light:'night',cut:'end',productAction:'closeCap'}
const approved=stageOutput(8).parse({text:'Plan',shots:[{...shot,studio}]})
test('stage 8 feeds the same rig into the studio, suggestion and camera file',()=>{
  const take={...shot,id:'private-id',reference:'private-url',studio:matchStudioPlan(approved)(shot)}
  const rig=suggestedRig(take)
  assert.equal(rig.lens,62)
  assert.equal(rig.light,'night')
  assert.deepEqual(direction(take).rig,rig)
  const plan=cameraPlan([take],[rig],'9:16','draft')
  assert.equal(plan.shots[0].productAction,'closeCap')
  assert.equal(plan.shots[0].frames.length,48)
  assert.equal(plan.shots[0].frames[0].z,5)
  assert.equal(plan.shots[0].frames.at(-1)?.z,4.2)
  assert.doesNotMatch(JSON.stringify(plan),/private/)
})
test('old, missing, edited and ambiguous plans cannot override a current shot',()=>{
  const old=stageOutput(8).parse({text:'old',shots:[shot]})
  for(const output of [old,undefined,null,{shots:[shot,{...shot,studio}]}])
    assert.equal(matchStudioPlan(output)(shot),undefined)
  for(const changes of [{prompt:'edited'},{action:'changed'},{dur:1},{no:2}])
    assert.equal(matchStudioPlan(approved)({...shot,...changes}),undefined)
})
test('unsupported numbers are rejected and a camera lock is binding',()=>{
  assert.throws(()=>stageOutput(8).parse({text:'bad',shots:[{...shot,studio:{...studio,lens:501}}]}))
  const locked={...shot,move:'Locked off'}
  assert.equal(matchStudioPlan({shots:[{...locked,studio}]})(locked)?.move,'fixed')
})

import {runStageWithClient} from '../lib/ai/stage-runner'

test('existing stage runner requests the cue in the original call and stores it in the draft',async()=>{
  let draft:Record<string,unknown>={}
  let calls=0
  const data:Record<string,unknown>={
    prompt_versions:{id:'version',text:'Plan [script]',placeholders:['script']},
    projects:{target_length:12,aspect_ratio:'9:16'},
    project_assets:[],
    stage_runs:[{id:'script',stage:3,output:{text:'approved script'}},{id:'plan',stage:7,output:{text:'approved breakdown'}}],
  }
  const client={from(table:string){
    return {
      data:data[table], select(){return this},eq(){return this},in(){return this},
      insert(){this.data={id:'run'};return this},
      update(record:Record<string,unknown>){draft=record;this.data=record;return this},
      single(){return this},
    }
  }}
  await runStageWithClient(client as unknown as Parameters<typeof runStageWithClient>[0],'user','project',
    {stage:8,promptVersionId:'version',values:{script:'the cap closes'}},()=>{},{
      async stream(request){
        calls++
        for(const text of ['Plan the cap closes','approved breakdown','approved script','9:16','first 2 seconds','studio','productAction'])
          assert.ok(request.prompt.includes(text),text)
        return {text:JSON.stringify(approved),model:'fixture',usage:{input_tokens:0,output_tokens:0}}
      },
    },'fixture')
  assert.equal(calls,1)
  assert.equal(draft.status,'draft')
  assert.deepEqual(draft.output,approved)
})
