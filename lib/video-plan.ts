import type {ModelSpec} from './buzzy/contracts'
export type PlanShot={id:string;no:number;dur:number;desc:string;action:string;size:string;angle:string;move:string;vo:string|null}
export function durationForModel(seconds:number,model:ModelSpec){
 if(model.kind!=='clip'||model.minDuration===undefined||model.maxDuration===undefined)throw new Error('video_limits_unavailable')
 const duration=model.durations?[...model.durations].sort((a,b)=>a-b).find(d=>d>=seconds):Math.max(model.minDuration,Math.ceil(seconds))
 if(duration===undefined||duration>model.maxDuration)throw new Error('split_block_required');return duration
}
export function blockPlan(shots:PlanShot[],form:'continuous'|'timestamped'){
 let time=0
 const cuts=shots.map(s=>{const start=time;time=Math.round((time+s.dur)*1000)/1000;return {shotId:s.id,shot:s.no,start,end:time,duration:s.dur}})
 const prompt=shots.map((s,i)=>`${form==='timestamped'?`[${cuts[i].start.toFixed(2)}–${cuts[i].end.toFixed(2)}s] `:''}${s.size}, ${s.angle}, ${s.move}. ${s.desc} ${s.action}`).join(form==='timestamped'?'\n':' Then a hard cut to ')
 return {cuts,duration:time,prompt}
}
export type EditSegment={shot:number;tryId:string;path:string;sourceIn:number;duration:number;timelineIn:number}
export function edlCsv(segments:EditSegment[]){return 'shot,try_id,source_in,source_out,timeline_in,timeline_out\r\n'+segments.map(s=>[s.shot,s.tryId,s.sourceIn,s.sourceIn+s.duration,s.timelineIn,s.timelineIn+s.duration].join(',')).join('\r\n')+'\r\n'}
