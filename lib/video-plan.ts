import type {ModelSpec} from './buzzy/contracts'
export type PlanShot={id:string;no:number;dur:number;desc:string;action:string;size:string;angle:string;move:string;vo:string|null;hasAudio?:boolean}
export function durationForModel(seconds:number,model:ModelSpec){
 if(model.kind!=='clip'||model.minDuration===undefined||model.maxDuration===undefined)throw new Error('video_limits_unavailable')
 const duration=model.durations?[...model.durations].sort((a,b)=>a-b).find(d=>d>=seconds):Math.max(model.minDuration,Math.ceil(seconds))
 if(duration===undefined||duration>model.maxDuration)throw new Error('split_block_required');return duration
}
export function blockPlan(shots:PlanShot[],form:'continuous'|'timestamped'){
 let time=0
 const cuts=shots.map(s=>{const start=time;time=Math.round((time+s.dur)*1000)/1000;return {shotId:s.id,shot:s.no,start,end:time,duration:s.dur}})
 // The video model is no agent: it films what the prompt says. So the rules of the course master prompt travel inside the prompt, as plain direction.
 const n=shots.length
 const rules=`Photorealistic cinematic film sequence, one single video${n>1?` with ${n-1} hard ${n===2?'cut':'cuts'} and ${n} parts`:''}. If images are attached, they are the approved frames of this sequence in order, image 1 for the first part, the next image for the next part: keep every person, their wardrobe, the architecture, the furniture, the place and the light exactly as in these images and change nothing about them. Performances stay natural, subtle and believable. Camera movement is slow, controlled and intentional, with no exaggerated motion. No music. Natural ambient sound only. Nobody speaks unless a spoken line is given.`
 const line=(s:PlanShot)=>`${s.size}, ${s.angle}, ${s.move}. ${s.desc} ${s.action}${s.vo&&s.no!==31?` Spoken line in this part: ${s.vo}${s.hasAudio?". The attached audio track is this exact line; the assigned character speaks it with synchronized lips. Nobody else speaks.":""}`:''}`
 const prompt=form==='timestamped'
  ?rules+'\n'+shots.map((s,i)=>`[${cuts[i].start.toFixed(2)}–${cuts[i].end.toFixed(2)}s] ${line(s)}`).join('\n')
  :rules+' The sequence: '+shots.map(line).join(' Then a hard cut to ')
 return {cuts,duration:time,prompt}
}
export type EditSegment={shot:number;tryId:string;path:string;sourceIn:number;duration:number;timelineIn:number}
export function edlCsv(segments:EditSegment[]){return 'shot,try_id,source_in,source_out,timeline_in,timeline_out\r\n'+segments.map(s=>[s.shot,s.tryId,s.sourceIn,s.sourceIn+s.duration,s.timelineIn,s.timelineIn+s.duration].join(',')).join('\r\n')+'\r\n'}
