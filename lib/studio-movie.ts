import { BlobSource, Input, MP4, canEncodeVideo, BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny'
import { paintPhoto, type PhotoShot } from './photo-motion'
import { movieProfile, type MovieSize } from './studio-quality'
import type { Rig } from './previs'

/** Render every planned sample, even on devices too slow for real-time playback. */
export async function studioMovie(rigs:Rig[] | PhotoShot[],aspect:number,size:MovieSize,signal:AbortSignal,report:(percent:number)=>void){
  const fps=24
  const counts=rigs.map(r=>Math.max(1,Math.round(r.seconds*fps)))
  const total=counts.reduce((sum,n)=>sum+n,0)
  signal.throwIfAborted()
  const {edge,width,height,bitrate}=movieProfile(size,aspect)
  if(!await canEncodeVideo('avc',{width,height,bitrate}))throw new Error('Unsupported AVC profile')
  signal.throwIfAborted()
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const stage=rigs.length && !('source' in rigs[0])
    ? (await import('./studio-scene')).createStage(canvas,aspect,edge) : null
  const target=new BufferTarget()
  const output=new Output({format:new Mp4OutputFormat(),target})
  try {
    const source=new CanvasSource(canvas,{codec:'avc',bitrate})
    output.addVideoTrack(source,{frameRate:fps})
    await output.start()
    let frame=0
    for(const [i,rig] of rigs.entries()){
      for(let j=0;j<counts[i];j++){
        signal.throwIfAborted()
        const t=j/Math.max(1,counts[i]-1)
        if('source' in rig)paintPhoto(canvas,rig,t)
        else {
          if(!stage || canvas.getContext('webgl2')?.isContextLost())throw new Error('WebGL context lost')
          stage.draw(rig,t)
        }
        await source.add(frame/fps,1/fps,{keyFrame:j===0})
        frame++
        if(frame%2===0){
          report(Math.min(99,Math.floor(frame*100/total)))
          await new Promise(resolve=>setTimeout(resolve,0))
        }
      }
    }
    await output.finalize()
    if(!target.buffer?.byteLength)throw new Error('Empty movie')
    const file=new Blob([target.buffer],{type:'video/mp4'})
    const input=new Input({source:new BlobSource(file),formats:[MP4]})
    try {
      const track=await input.getPrimaryVideoTrack()
      if(!track || await track.getDisplayWidth()!==width || await track.getDisplayHeight()!==height)
        throw new Error('Incorrect preview dimensions')
      const stats=await track.computePacketStats()
      if(stats.packetCount!==total || Math.abs(await input.computeDuration()-total/fps)>.001)
        throw new Error('Incomplete preview')
      return file
    }finally{
      input.dispose()
    }
  }catch(error){
    if(output.state!=='finalized')await output.cancel().catch(()=>{})
    throw error
  }finally{
    stage?.dispose()
  }
}
