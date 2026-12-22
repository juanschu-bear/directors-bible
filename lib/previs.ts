import type { StudioCue } from './studio-plan'
import type { MovieSize } from './studio-quality'

export const moves = ['fixed', 'push', 'pull', 'left', 'right', 'orbit', 'pan', 'zoom'] as const
export type Move = typeof moves[number]
export const lights = ['day','gold','night'] as const
export const cuts = ['direct','action','sound','end'] as const
export type Rig = { light?:typeof lights[number]; cut?:typeof cuts[number]; move: Move; lens: number; height: number; travel: number; seconds: number; distance: number }
export type Take = { studio?:StudioCue; desc?:string; purpose?:string; vo?:string|null; id: string; no: number; size: string; angle: string; move: string; dur: number; action: string; reference: string | null }

export function suggestedRig(s: Take): Rig {
  if(s.studio){
    const {move,lens,height,distance,travel,light,cut}=s.studio
    return {move,lens,height,distance,travel,light,cut,seconds:s.dur}
  }
  const cue = s.move.toLowerCase()
  const move: Move = /static|locked|statisch|feststeh|fija/.test(cue) ? 'fixed'
    : /orbit|arc|kreis|órbita/.test(cue) ? 'orbit'
    : /pan\b|schwenk|paneo/.test(cue) ? 'pan'
    : /zoom in|heranzoomen|acercar zoom/.test(cue) ? 'zoom'
    : /left|links|izquier/.test(cue) ? 'left'
    : /right|rechts|derech/.test(cue) ? 'right'
    : /pull|dolly out|zurück|retroce/.test(cue) ? 'pull'
    : /push|dolly in|vorwärts|heran|acerca|avance/.test(cue) ? 'push' : 'fixed'
  return {
    move, seconds: s.dur > 0 ? s.dur : 3, lens: 35, travel: 1.2,
    height: /low|frosch|contrapicado/i.test(s.angle) ? .65 : /high|vogel|picado/i.test(s.angle) ? 2.7 : 1.55,
    distance: /close|nah|primer plano/i.test(s.size) ? 2.2 : /wide|total|general/i.test(s.size) ? 7 : 4.5,
  }
}

export function pose(r: Rig, progress: number) {
  const t = Math.min(1, Math.max(0, progress))
  const offset = (t - .5) * r.travel
  const angle = r.move === 'orbit' ? offset / r.distance : 0
  const x = r.move === 'left' ? -offset : r.move === 'right' ? offset : Math.sin(angle) * r.distance
  const z = Math.cos(angle) * r.distance + (r.move === 'push' ? (1-t)*r.travel : r.move === 'pull' ? t*r.travel : 0)
  return { x, y:r.height, z, aimX:r.move === 'pan' ? offset : 0, aimY:1.2, lens:r.lens * (r.move === 'zoom' ? 1+t*r.travel/r.distance : 1) }
}
export function cameraPlan(takes: Take[], rigs: Rig[], format: string, previewSize?: MovieSize) {
  return { version:1, format, previewSize, fps:24, shots:takes.map(({no}, i) => {
    const rig = rigs[i]
    const count = Math.max(1,Math.round(rig.seconds*24))
    return { no, rig, ...(takes[i].studio?.productAction?{productAction:takes[i].studio?.productAction}:{}), frames:Array.from({length:count}, (_,j)=>pose(rig,j/Math.max(1,count-1))) }
  }) }
}

/** Respect the edit order, including a deliberately shortened selection of blocks. */
export function previewOrder<S extends {no:number}>(shots:S[], blocks:{shot_from:number;shot_to:number}[]) {
  return blocks.length ? blocks.flatMap(b=>shots.filter(s=>s.no>=b.shot_from && s.no<=b.shot_to)) : shots
}
