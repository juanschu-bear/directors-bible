/** Below this much change per second (mean scene score on a 320 px wide copy) a second counts as frozen. Set from measured material: a static frame sits at 0.0002 to 0.0006, a person talking to a still camera at 0.001 to 0.005, a feed clip at 0.006 and up. */
export const IDLE_FLOOR=0.0008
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
