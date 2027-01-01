import {z} from 'zod'
import {cuts, lights, moves, type Take} from './previs'

// Optional for old stage runs. Distances are in metres, focal length in mm.
export const studioCue=z.object({
  move:z.enum(moves), lens:z.number().int().min(18).max(100),
  height:z.number().min(.3).max(4), distance:z.number().min(1).max(10),
  travel:z.number().min(.1).max(4), light:z.enum(lights), cut:z.enum(cuts),
  productAction:z.enum(['closeCap','openCap']).optional(),
})
export type StudioCue=z.infer<typeof studioCue>

export const studioInstructions=[
  'For each shot include studio, a compact machine-readable translation of this same shot for previsualization.',
  'Use the approved script and planning decisions. Do not invent extra actions, camera motion or new shots.',
  'Match move to the written move. For a locked or unsupported camera use fixed. Respect specified optics and lighting.',
  'Lens is focal length in mm on a 36 mm sensor. Height, distance to subject at closest approach and total travel are in metres. Use 0.1 for ignored travel on fixed shots.',
  'Light is the closest preview preset. Cut describes the transition out of this shot. Use end only for the last shot.',
  'Omit productAction unless the action explicitly opens or closes a bottle cap. Duration comes only from dur.',
].join(' ')

// The approval RPC copies the shot fields, but keeps richer JSON in stage_runs.
// Never bind on number alone: an edit can reuse both the shot number and id.
const fields=['no','size','angle','move','dur','desc','action','purpose','vo','prompt','attach','act','actName','actSub'] as const
type Identity=Pick<Required<Take>,'no'|'size'|'angle'|'move'|'dur'|'desc'|'action'|'purpose'|'vo'> &
  {prompt:string;attach:string;act:number;actName:string;actSub:string}

export function matchStudioPlan(output:unknown){
  const plan=z.object({shots:z.array(z.object({no:z.number().int()}).passthrough())}).safeParse(output)
  const rows=plan.success?plan.data.shots:[]
  const byNo=new Map(rows.map(row=>[row.no,row]))
  return (shot:Identity):StudioCue|undefined=>{
    const row=byNo.get(shot.no)
    if(!row || rows.length!==byNo.size || !fields.every(k=>row[k]===shot[k]))return
    const cue=studioCue.safeParse(row.studio)
    if(!cue.success)return
    if(/static|locked|statisch|feststeh|fija/i.test(shot.move))cue.data.move='fixed'
    return cue.data
  }
}
