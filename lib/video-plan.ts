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
 // Idle seconds were the first thing wrong with the early clips: people stood, sat and looked while a slow camera drifted. So every part is an action now, and the camera serves it.
 const n=shots.length
 const rules=`Photorealistic cinematic film sequence, one single video${n>1?` with ${n-1} hard ${n===2?'cut':'cuts'} and ${n} parts`:''}. If images are attached, they are the approved frames of this sequence in order, image 1 for the first part, the next image for the next part: keep every person, their wardrobe, the architecture, the furniture, the place and the light exactly as in these images and change nothing about them. Every part is one action that begins and ends inside its seconds: the first frame is already in motion and the last frame shows the action completed. Nobody stands, sits, looks or waits without doing something; no empty mood shot, no pause before the action starts. Performances stay natural and believable, with real purpose in every movement. The camera serves the action and is never the only thing that moves; no slow drift over a still scene. No music. Natural ambient sound only. Nobody speaks unless a spoken line is given.`
 const line=(s:PlanShot)=>`${s.size}, ${s.angle}, ${s.move}. ${s.desc} ${s.action.trim()}${s.vo&&s.no!==31?` Spoken line in this part: ${s.vo}${s.hasAudio?". The attached audio track is this exact line; the assigned character speaks it with synchronized lips. Nobody else speaks.":""}`:''}`
 const prompt=form==='timestamped'
  ?rules+'\n'+shots.map((s,i)=>`[${cuts[i].start.toFixed(2)}–${cuts[i].end.toFixed(2)}s] ${line(s)}`).join('\n')
  :rules+' The sequence: '+shots.map(line).join(' Then a hard cut to ')
 return {cuts,duration:time,prompt}
}
/** A shot that names no action gets no clip: the model would fill its seconds with waiting, and the check would fail the clip anyway. An action that is only standing, sitting, looking or waiting, with nothing following it, counts as none. */
const IDLE_VERB=/^(?:stand|sit|wait|look|watch|gaze|stare|remain|linger|rest|pause|breathe)(?:s|es|ing)?(?:\s+(?:still|there|quietly|calmly|silently|motionless|ahead|away|on|in|at|by|to|toward|towards|into|out|beside|near|behind|under|over|against|for|with|around|through|across)\b|[.!]?$)/i
// What may stand before the verb: a subject, nothing else. Once a word that is no subject appears, the action has begun and the idle words that follow are objects ("winds her watch", "rests the glass").
const SUBJECT=/^(?:is|are|he|she|they|it|the|a|an|his|her|their|its|old|young|little|tall|man|woman|boy|girl|father|mother|son|daughter|child|guest|guests|host|waiter|waitress|driver|[A-Z][\w'-]*)[,.]?$/
export function hasAction(shot:{action:string}){
 const a=shot.action.trim().replace(/\s+/g,' ');if(a.length<4)return false
 if(/\b(?:and|then|before|until|while)\b|[,;]/.test(a))return true
 const words=a.split(' ')
 for(let i=0;i<Math.min(words.length,5);i++){if(IDLE_VERB.test(words.slice(i).join(' ')))return false;if(!SUBJECT.test(words[i]))return true}
 return true
}
export function shotsWithoutAction<T extends {no:number;action:string}>(shots:T[]){return shots.filter(s=>!hasAction(s))}
export type EditSegment={shot:number;tryId:string;path:string;sourceIn:number;duration:number;timelineIn:number}
export function edlCsv(segments:EditSegment[]){return 'shot,try_id,source_in,source_out,timeline_in,timeline_out\r\n'+segments.map(s=>[s.shot,s.tryId,s.sourceIn,s.sourceIn+s.duration,s.timelineIn,s.timelineIn+s.duration].join(',')).join('\r\n')+'\r\n'}
