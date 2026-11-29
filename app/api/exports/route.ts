import {plannerPdf,shotTableXlsx} from '@/lib/export-formats'
import {projectPackage} from '@/lib/project-package'
import {blockPackage} from '@/lib/block-package'
export const maxDuration=300
import { requireUser } from '@/lib/auth'
import { getProjectId } from '@/lib/projects'
import { apiError } from '@/lib/http'
import { parseShotNumbers, plannerExcerpt, shotTableCsv } from '@/lib/exports'
export async function GET(request: Request) {
  try {
    const { supabase } = await requireUser()
    const params = new URL(request.url).searchParams
    const format = params.get('format') ?? 'txt'
    if(format==='handover'){const block=params.get('block');const {stream,name}=await blockPackage(block&&block!=='all'?block:undefined,params.get('projectId')??undefined);return new Response(stream,{headers:{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${name}.zip"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
    if(format==='filmplan'){
      const pid=await getProjectId(params.get('projectId')??undefined)
      const {data:all,error:fe}=await supabase.from('shots').select('*').is('archived_at',null).eq('project_id',pid).order('no');if(fe)throw fe
      const {data:bl,error:be}=await supabase.from('video_blocks').select('position,shot_from,shot_to').eq('project_id',pid).is('archived_at',null).order('position');if(be)throw be
      const {data:pr}=await supabase.from('projects').select('title').eq('id',pid).maybeSingle()
      const total=all.reduce((n,x)=>n+Number(x.dur??0),0)
      const rows=all.map(x=>[`Shot ${x.no}`,`Size: ${x.size}`,`Angle: ${x.angle}`,`Camera movement: ${x.move}`,`Duration: ${x.dur} s`,`Image and action: ${x.desc} ${x.action}`,`Narrative purpose: ${x.purpose}`,`Dialogue: ${x.vo??'No dialogue'}`].join('\n')).join('\n\n')
      const text=`WHOLE FILM PLAN: ${pr?.title??'Film'}\n\nThis is the complete shot planner of the film, so you can plan it as one piece before anything is generated. ${all.length} shots, ${total.toFixed(1)} seconds, 16:9.\n\nHOW I WORK\n- I send the material block by block: for each block the approved frame of every shot and one character sheet per person. The approved frame decides how a shot looks. The planner decides action, camera movement, duration and dialogue.\n- Blocks in film order: ${bl.map((b,i)=>`Block ${i+1} = Shots ${b.shot_from} to ${b.shot_to}`).join('; ')}.\n- Spoken lines exist only where "Dialogue" gives a line. No music in any clip. One score is added across the whole film at the end.\n\nWHAT I NEED FROM YOU NOW\nPlan only, generate nothing and spend no credits.\n1. For every shot, decide how it has to be generated: together with its neighbours in one generation, alone as a single generation, or alone with a start frame and an end frame. Shots with several people at the table go alone. Shots with a visible transformation or effect go alone with a start frame and an end frame, and you tell me which extra start or end image I have to prepare.\n2. Every shot that is generated alone gets at least the minimum duration of the model and is trimmed to its planner duration afterwards.\n3. For every shot with people who sit or stand, propose one small natural action per person, so nobody looks like a statue.\n4. Give every camera move a distance and a time.\n5. Describe how each cut connects to the next shot: direction and speed of the camera, and which sound bridges the cut.\n6. Return the result as one table: shot, generation method, duration to generate, camera move with distance and time, actions of the people, connection to the next shot, extra images needed.\n\nSHOT PLANNER\n\n${rows}\n`
      return new Response(text,{headers:{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="Gesamtplan_Buzzy.txt"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
    }
    if (!['txt','csv','pdf','xlsx','zip'].includes(format)) return Response.json({ error: 'invalid_format' }, { status: 400 })
    if(format==='zip')return new Response(await projectPackage(params.get('projectId')??undefined),{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename=directors-bible.zip','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
    let query = supabase.from('shots').select('*').is('archived_at',null).eq('project_id', await getProjectId(params.get('projectId') ?? undefined)).order('no')
    const numbers = ['txt','pdf'].includes(format) ? parseShotNumbers(params.get('shots')) : null
    if (numbers) query = query.in('no', numbers)
    const { data, error } = await query
    if (error) throw error
    if (numbers && data.length !== numbers.length) return Response.json({ error: 'shots_not_found' }, { status: 404 })
    const bytes=format==='pdf'?await plannerPdf(data):format==='xlsx'?await shotTableXlsx(data):null
    const mime=format==='pdf'?'application/pdf':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':format==='csv'?'text/csv; charset=utf-8':'text/plain; charset=utf-8'
    return new Response(bytes?new Uint8Array(bytes).buffer:format === 'csv' ? shotTableCsv(data) : plannerExcerpt(data), {
      headers: { 'Content-Type': mime,
        'Content-Disposition': `attachment; filename="shot-planner.${format}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) { return apiError(error) }
}
