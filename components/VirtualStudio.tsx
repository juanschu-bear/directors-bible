'use client'

import { useEffect, useRef, useState } from 'react'
import { cameraPlan, moves, suggestedRig, type Rig, type Take } from '@/lib/previs'
import type { createStage } from '@/lib/studio-scene'
import type de from '@/app/[lang]/dictionaries/de.json'
import css from './VirtualStudio.module.css'

type Props = { projectId:string; takes:Take[]; format:string; labels:typeof de.studio }
type Stage = ReturnType<typeof createStage>
const controls = [
  ['lens',18,100,1,'mm'],['height',.3,4,.05,'m'],['distance',1,10,.1,'m'],
  ['travel',.1,4,.1,'m'],['seconds',.5,30,.1,'s'],
] as const

export function VirtualStudio(props:Props) {
  const [open,setOpen]=useState(false)
  const key=JSON.stringify(props.takes.map(t=>[t.id,t.dur,t.move,t.size,t.angle]))
  return <details className={css.studio} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Virtual Studio · {props.format} · {props.takes.length} Shots</summary>
    {open && <Preview key={key} {...props}/>}
  </details>
}

function Preview({projectId,takes,format,labels:l}:Props) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const stage=useRef<Stage|null>(null)
  const [failed,setFailed]=useState(false)
  const [index,setIndex]=useState(0)
  const [playing,setPlaying]=useState(false)
  const [progress,setProgress]=useState(0)
  const [a,b]=format.split(':').map(Number)
  const aspect=a/b
  const storage=(s:Take)=>JSON.stringify(['previs-v1',projectId,s.id,s.move,s.angle,s.size,s.dur])
  const [rigs,setRigs]=useState(()=>takes.map(s=>{
    const base=suggestedRig(s)
    try{
      const data=JSON.parse(localStorage.getItem(storage(s))??'null')
      if(data && moves.includes(data.move) && controls.every(([k,min,max])=>
        Number.isFinite(data[k]) && ((data[k]>=min && data[k]<=max)||data[k]===base[k]))) return {...base,...data} as Rig
    }catch{/* Private browsing may disable storage. */}
    return base
  }))
  const shot=takes[index], rig=rigs[index]
  const current=useRef({rig,progress})
  useEffect(()=>{
    current.current={rig,progress}
    stage.current?.draw(rig,progress)
  },[rig,progress])
  useEffect(()=>{
    let cancelled=false
    import('@/lib/studio-scene').then(({createStage})=>{
      if(cancelled || !canvas.current)return
      stage.current=createStage(canvas.current,aspect)
      stage.current.draw(current.current.rig,current.current.progress)
    }).catch(()=>{if(!cancelled)setFailed(true)})
    return ()=>{cancelled=true;stage.current?.dispose();stage.current=null}
  },[aspect])
  useEffect(()=>{
    if(!playing)return
    let frame=0,last=performance.now()
    const advance=(now:number)=>{
      const next=current.current.progress+(now-last)/(rig.seconds*1000)
      last=now
      if(next>=1){
        if(index+1<takes.length){setIndex(index+1);setProgress(0)}
        else{setPlaying(false);setProgress(1)}
        return
      }
      setProgress(next)
      frame=requestAnimationFrame(advance)
    }
    frame=requestAnimationFrame(advance)
    return ()=>cancelAnimationFrame(frame)
  },[playing,rig.seconds,index,takes.length])
  function change(patch:Partial<Rig>){
    const value={...rig,...patch}
    setRigs(rigs.map((r,i)=>i===index?value:r))
    try{localStorage.setItem(storage(shot),JSON.stringify(value))}catch{/* In-memory edits remain usable. */}
  }
  function download(){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(cameraPlan(takes,rigs,format))],{type:'application/json'}))
    a.download='directors-os-camera.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  return <>
    <p className="note">{l.hint}</p>
    <div className={css.grid}>
      <div>
        <div className={css.monitor}>
          {failed ? <p role="status">{l.fallback}</p> :
          <canvas ref={canvas} aria-label="Virtual Studio" style={{aspectRatio:aspect,width:'100%',maxWidth:aspect*470}}/>}
        </div>
        <input aria-label={l.duration} type="range" min={0} max={1} step={.001} value={progress}
          onChange={e=>{setPlaying(false);setProgress(+e.target.value)}}/>
        <div className={css.row}>
          <button type="button" className="btn primary" onClick={()=>{
            if(!playing && progress>=1){setIndex(index===takes.length-1?0:index);setProgress(0)}
            setPlaying(!playing)
          }}>{playing?l.pause:l.play}</button>
          <span>{(rig.seconds*progress).toFixed(1)} / {rig.seconds.toFixed(1)} s</span>
          <select className="input" aria-label={l.shot} value={index} onChange={e=>{
            setPlaying(false);setIndex(+e.target.value);setProgress(0)
          }}>{takes.map((s,i)=><option key={s.id} value={i}>{l.shot} {s.no}</option>)}</select>
        </div>
      </div>
      <div>
        {shot.reference && <a href={shot.reference} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={css.ref} src={shot.reference} alt={l.ref}/></a>}
        <strong>{l.shot} {shot.no}</strong>
        <p className="note">{[shot.size,shot.angle,shot.move].filter(Boolean).join(' · ')}</p>
        <p>{shot.action}</p>
        <select className="input" aria-label="Camera" value={rig.move} onChange={e=>change({move:e.target.value as Rig['move']})}>
          {moves.map((m,i)=><option key={m} value={m}>{l.moves[i]}</option>)}
        </select>
        {controls.map(([k,min,max,step,unit])=><label key={k} className={css.control}>
          {l[k==='seconds'?'duration':k]} <output>{+rig[k].toFixed(2)} {unit}</output>
          <input type="range" min={min} max={Math.max(max,k==='seconds'?shot.dur:0)} step={step} value={rig[k]}
            disabled={k==='travel' && rig.move==='fixed'} onChange={e=>change({[k]:+e.target.value})}/>
        </label>)}
      </div>
    </div>
    <p className="note">{l.save}</p>
    <div className={css.row}>
      <button type="button" className="btn" onClick={()=>{setPlaying(false);setProgress(0);change(suggestedRig(shot))}}>{l.reset}</button>
      <button type="button" className="btn" onClick={download}>{l.export}</button>
    </div>
  </>
}
