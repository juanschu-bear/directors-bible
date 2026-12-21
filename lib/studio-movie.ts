import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny'
import { createStage } from './studio-scene'
import type { Rig } from './previs'

/** Render every planned sample, even on devices too slow for real-time playback. */
export async function studioMovie(rigs:Rig[],aspect:number,signal:AbortSignal,report:(percent:number)=>void){
  const fps=24
  const counts=rigs.map(r=>Math.max(1,Math.round(r.seconds*fps)))
  const total=counts.reduce((sum,n)=>sum+n,0)
  signal.throwIfAborted()
  const canvas=document.createElement('canvas')
  const stage=createStage(canvas,aspect,768)
  const target=new BufferTarget()
  const output=new Output({format:new Mp4OutputFormat(),target})
  try {
    const source=new CanvasSource(canvas,{codec:'avc',bitrate:3_000_000})
    output.addVideoTrack(source,{frameRate:fps})
    await output.start()
    let frame=0
    for(const [i,rig] of rigs.entries()){
      for(let j=0;j<counts[i];j++){
        signal.throwIfAborted()
        stage.draw(rig,j/Math.max(1,counts[i]-1))
        await source.add(frame/fps,1/fps,{keyFrame:j===0})
        frame++
        if(frame%2===0){
          report(Math.floor(frame*100/total))
          await new Promise(resolve=>setTimeout(resolve,0))
        }
      }
    }
    await output.finalize()
    if(!target.buffer?.byteLength)throw new Error('Empty movie')
    return new Blob([target.buffer],{type:'video/mp4'})
  }catch(error){
    await output.cancel().catch(()=>{})
    throw error
  }finally{
    stage.dispose()
  }
}
