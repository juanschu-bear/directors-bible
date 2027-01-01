import { suggestedRig, type Rig, type Take } from './previs'
import type { ModelSpec } from './buzzy/contracts'
import { durationForModel } from './video-plan'

export function direction(s:Take, next?:Take) {
  if(s.studio)return {rig:suggestedRig(s),reason:'approvedPlan'} as const
  const script = [s.desc,s.action,s.purpose].join(' ').toLowerCase()
  const motion = /walk|run\b|runs|crosses|läuft|geht|rennt|durchquert|camina|corre|cruza/i.test(s.action)
  const detail = /detail|close|nah|primer plano|detalle/i.test(s.size || script)
  const wide = /wide|total|general|establish/i.test(s.size || script)
  const rig:Rig = suggestedRig(s)
  const reason = s.move.trim() ? 'script' : motion ? 'follow' : detail ? 'detail' : wide ? 'wide' : 'steady'
  if(reason==='follow') rig.move=/links|left|izquierda/i.test(s.action)?'left':'right'
  if(reason==='wide') rig.move='push'
  rig.lens=detail?50:wide?28:40
  rig.travel=Math.max(.2,Math.min(2,Math.round(rig.seconds*4)/10))
  rig.light=/night|nacht\b|noche|moonlight/.test(script)?'night':
    /sunset|sunrise|golden|abend|sonnen|atardecer|amanecer|candle|kerzen|christmas|weihnacht|navidad/.test(script)?'gold':'day'
  rig.cut=!next?'end':next.vo?.trim()?'sound':motion?'action':'direct'
  return {rig,reason} as const
}

export type BudgetBlock = {count:number;model:string|null;resolution:string;duration:number|null}
export function budget(takes:Take[],rigs:Rig[],blocks:BudgetBlock[],models:ModelSpec[]) {
  let start=0
  return blocks.map(b=>{
    const first=start
    start+=b.count
    const seconds=Number(rigs.slice(first,start).reduce((sum,r)=>sum+r.seconds,0).toFixed(3))
    const same=rigs.slice(first,start).every((r,i)=>r.seconds===takes[first+i].dur)
    const model=models.find(m=>m.id===b.model)
    const row={...b,first,start,name:model?.name,seconds,credits:null,billed:null,split:false}
    if(!model || !seconds || !model.resolutions.includes(b.resolution))return row
    try {
      const billed=durationForModel(same && b.duration ? Math.max(seconds,b.duration) : seconds,model)
      const rate=model.prices.find(p=>p.resolution===b.resolution)
      return {...row,billed,credits:rate?Math.ceil(rate.credits*(rate.per==='second'?billed:1)*10000)/10000:null}
    } catch (e) {
      return {...row,split:e instanceof Error && e.message==='split_block_required'}
    }
  })
}
