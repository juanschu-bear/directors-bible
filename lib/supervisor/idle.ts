/** Below this mean frame-to-frame luma difference (0 to 255, measured on a 320 px wide copy) a second counts as frozen. Set from measured material: a still picture with compression noise sits at 0.03 to 0.06, a person talking to a still camera at 1 to 5, a small object moving steadily across a still frame at 1.2, a feed clip at 0.6 to 4. */
export const IDLE_FLOOR=0.2
export type IdleRange={from:number;to:number}
/** Full seconds without movement, joined into ranges: [{from:3,to:5}] means seconds 3 and 4 were frozen. */
export function idleRanges(motion:number[],floor=IDLE_FLOOR):IdleRange[]{
 const out:IdleRange[]=[]
 motion.forEach((m,s)=>{if(m>=floor)return;const last=out.at(-1);if(last&&last.to===s)last.to=s+1;else out.push({from:s,to:s+1})})
 return out
}
export function idleNote(ranges:IdleRange[]){
 if(!ranges.length)return 'Movement in every second.'
 const list=ranges.map(r=>r.to-r.from===1?`second ${r.from}`:`seconds ${r.from} to ${r.to}`).join(', ')
 return `Frozen picture in ${list}: nothing moves there. The clip has idle time.`
}
