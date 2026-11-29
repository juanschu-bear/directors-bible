import 'server-only'
import { requireUser } from './auth'
import { getProjectId } from './projects'

/** The whole film as one text for the video agent: every shot, the block order and the brief to plan first. */
export async function filmPlan(projectId?: string) {
  const { supabase } = await requireUser()
      const pid=await getProjectId(projectId)
      const {data:all,error:fe}=await supabase.from('shots').select('*').is('archived_at',null).eq('project_id',pid).order('no');if(fe)throw fe
      const {data:bl,error:be}=await supabase.from('video_blocks').select('position,shot_from,shot_to').eq('project_id',pid).is('archived_at',null).order('position');if(be)throw be
      const {data:pr}=await supabase.from('projects').select('title').eq('id',pid).maybeSingle()
      const total=all.reduce((n,x)=>n+Number(x.dur??0),0)
      const rows=all.map(x=>[`Shot ${x.no}`,`Size: ${x.size}`,`Angle: ${x.angle}`,`Camera movement: ${x.move}`,`Duration: ${x.dur} s`,`Image and action: ${x.desc} ${x.action}`,`Narrative purpose: ${x.purpose}`,`Dialogue: ${x.vo??'No dialogue'}`].join('\n')).join('\n\n')
      const text=`WHOLE FILM PLAN: ${pr?.title??'Film'}\n\nThis is the complete shot planner of the film, so you can plan it as one piece before anything is generated. ${all.length} shots, ${total.toFixed(1)} seconds, 16:9.\n\nHOW I WORK\n- I send the material block by block: for each block the approved frame of every shot and one character sheet per person. The approved frame decides how a shot looks. The planner decides action, camera movement, duration and dialogue.\n- Blocks in film order: ${bl.map((b,i)=>`Block ${i+1} = Shots ${b.shot_from} to ${b.shot_to}`).join('; ')}.\n- Spoken lines exist only where "Dialogue" gives a line. No music in any clip. One score is added across the whole film at the end.\n\nWHAT I NEED FROM YOU NOW\nPlan only, generate nothing and spend no credits.\n1. For every shot, decide how it has to be generated: together with its neighbours in one generation, alone as a single generation, or alone with a start frame and an end frame. Shots with several people at the table go alone. Shots with a visible transformation or effect go alone with a start frame and an end frame, and you tell me which extra start or end image I have to prepare.\n2. Every shot that is generated alone gets at least the minimum duration of the model and is trimmed to its planner duration afterwards.\n3. For every shot with people who sit or stand, propose one small natural action per person, so nobody looks like a statue.\n4. Give every camera move a distance and a time.\n5. Describe how each cut connects to the next shot: direction and speed of the camera, and which sound bridges the cut.\n6. Return the result as one table: shot, generation method, duration to generate, camera move with distance and time, actions of the people, connection to the next shot, extra images needed.\n\nSHOT PLANNER\n\n${rows}\n`
  return text
}
