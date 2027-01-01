'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { cameraPlan, lights, cuts, pose, moves, suggestedRig, type Rig, type Take } from '@/lib/previs'
import { direction, budget, type BudgetBlock } from '@/lib/direction'
import type { ModelSpec } from '@/lib/buzzy/contracts'
import type { createStage } from '@/lib/studio-scene'
import type de from '@/app/[lang]/dictionaries/de.json'
import type { MovieSize } from '@/lib/studio-quality'
import { StudioMovie } from './StudioMovie'
import css from './VirtualStudio.module.css'

type Props = { models:ModelSpec[]; blocks:BudgetBlock[]; projectId:string; takes:Take[]; format:string; labels:typeof de.studio }
type Stage = ReturnType<typeof createStage>
const controls = [
  ['lens',18,100,1,'mm'],['height',.3,4,.05,'m'],['distance',1,10,.1,'m'],
  ['travel',.1,4,.1,'m'],['seconds',.5,30,.1,'s'],
] as const

export function VirtualStudio(props:Props) {
  const [open,setOpen]=useState(false)
  const key=JSON.stringify(props.takes.map(t=>[t.id,t.dur,t.move,t.size,t.angle,t.action,t.desc,t.vo,t.purpose,t.studio]))
  return <details className={`pickbox ${css.studio}`} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--brassink)" strokeWidth="1.7" aria-hidden="true">
        <rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10l6-3v10l-6-3Z"/><circle cx="7" cy="11" r="1.5"/>
      </svg>
      <b>Virtual Studio</b><span className="lab">{props.format} · {props.takes.length} Shots</span>
      <span className="chg" aria-hidden="true">{open?'−':'+'}</span>
    </summary>
    {open && <Preview key={key} {...props}/>}
  </details>
}

function Preview({projectId,takes,format,blocks,models,labels:l}:Props) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const stage=useRef<Stage|null>(null)
  const [failed,setFailed]=useState(false)
  const [size,setSize]=useState<MovieSize>('hd')
  const [index,setIndex]=useState(0)
  const [playing,setPlaying]=useState(false)
  const [progress,setProgress]=useState(0)
  const [a,b]=format.split(':').map(Number)
  const aspect=a/b
  const storage=(s:Take)=>JSON.stringify(['previs-v1',projectId,s.id,s.move,s.angle,s.size,s.dur,...(s.studio?[s.studio]:[])])
  const [rigs,setRigs]=useState(()=>takes.map(s=>{
    const base=suggestedRig(s)
    try{
      const data=JSON.parse(localStorage.getItem(storage(s))??'null')
      if(data && (!data.light || lights.includes(data.light)) && (!data.cut || cuts.includes(data.cut)) && moves.includes(data.move) && controls.every(([k,min,max])=>
        Number.isFinite(data[k]) && ((data[k]>=min && data[k]<=max)||data[k]===base[k]))) return {...base,...data} as Rig
    }catch{/* Private browsing may disable storage. */}
    return base
  }))
  const shot=takes[index], rig=rigs[index]
  const costs=useMemo(()=>budget(takes,rigs,blocks,models),[takes,rigs,blocks,models])
  const total=costs.every(c=>c.credits!==null)?+costs.reduce((sum,c)=>sum+(c.credits??0),0).toFixed(4):null
  const {rig:proposal,reason}=direction(shot,takes[index+1])
  const active=(!shot.studio || rig.seconds===proposal.seconds) && Object.entries(proposal).every(([k,v])=>k==='seconds'||rig[k as keyof Rig]===v)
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
    a.href=URL.createObjectURL(new Blob([JSON.stringify(cameraPlan(takes,rigs,format,size))],{type:'application/json'}))
    a.download='directors-os-camera.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  return <div className={css.body}>
    <div className={css.grid}>
      <div>
        <div className={css.monitor}>
          {failed ? <p role="status">{l.fallback}</p> :
          <div className={css.frame} style={{maxWidth:aspect*470}}>
          <canvas ref={canvas} aria-label="Virtual Studio" style={{aspectRatio:aspect,width:'100%',display:'block'}}/>
          <div className={css.hud}><span>{l.stage}</span><span>{Math.round(pose(rig,progress).lens)} mm</span></div>
          </div>}
        </div>
        <input aria-label={l.duration} type="range" min={0} max={1} step={.001} value={progress}
          onChange={e=>{setPlaying(false);setProgress(+e.target.value)}}/>
        <div className={css.row}>
          <button type="button" className="btn primary" onClick={()=>{
            if(!playing && progress>=1){setIndex(index===takes.length-1?0:index);setProgress(0)}
            setPlaying(!playing)
          }}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d={playing?'M2 2h4v12H2zM10 2h4v12h-4z':'M3 1l11 7-11 7Z'}/></svg>{playing?l.pause:l.play}</button>
          <span>{(rig.seconds*progress).toFixed(1)} / {rig.seconds.toFixed(1)} s</span>
          <select className="input" aria-label={l.shot} value={index} onChange={e=>{
            setPlaying(false);setIndex(+e.target.value);setProgress(0)
          }}>{takes.map((s,i)=><option key={s.id} value={i}>#{String(s.no).padStart(2,'0')}</option>)}</select>
        </div>
      </div>
      <div>
        {shot.reference && <a href={shot.reference} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={css.ref} src={shot.reference} alt={l.ref}/></a>}
        <h3>{l.shot} {String(shot.no).padStart(2,'0')}</h3>
        <p className="note">{[shot.size,shot.angle,shot.move].filter(Boolean).join(' · ')}</p>
        <p>{shot.action||shot.desc}</p>
        <section className={css.advisor}>
          <strong>{shot.studio?l.planTitle:l.advisor}</strong>
          <h3>{l.moves[moves.indexOf(proposal.move)]} · {proposal.lens} mm · {proposal.distance} m</h3>
          <p>{l[reason]}</p>
          {shot.studio && <p>{shot.purpose}</p>}
          {shot.studio?.productAction && <p>{l[shot.studio.productAction]}</p>}
          <p className="note">{l[proposal.light!]} · {l[proposal.cut!]}</p>
          <button type="button" className="btn ghost" disabled={active} onClick={()=>{
            setPlaying(false);setProgress(0);change(shot.studio?proposal:{...proposal,seconds:rig.seconds})
          }}>{active?'✓ '+l.active:shot.studio?l.restorePlan:l.apply}</button>
        </section>
        <details className="pickbox">
        <summary><b>{l.manual}</b><span className="chg">⌄</span></summary>
        <div className={css.settings}>
        <label>{l.camera}<select aria-label={l.camera} className="input" value={rig.move} onChange={e=>change({move:e.target.value as Rig['move']})}>
          {moves.map((m,i)=><option key={m} value={m}>{l.moves[i]}</option>)}
        </select></label>
        <label>{l.lighting}<select aria-label={l.lighting} className="input" value={rig.light??'day'} onChange={e=>change({light:e.target.value as Rig['light']})}>
          {lights.map(m=><option key={m} value={m}>{l[m]}</option>)}
        </select></label>
        <label>{l.transition}<select aria-label={l.transition} className="input" value={rig.cut??'direct'} onChange={e=>change({cut:e.target.value as Rig['cut']})}>
          {cuts.map(m=><option key={m} value={m}>{l[m]}</option>)}
        </select></label>
        {controls.map(([k,min,max,step,unit])=><label key={k} className={css.control}>
          {l[k==='seconds'?'duration':k]} <output>{+rig[k].toFixed(2)} {unit}</output>
          <input type="range" min={min} max={Math.max(max,k==='seconds'?shot.dur:0)} step={step} value={rig[k]}
            disabled={k==='travel' && rig.move==='fixed'} onChange={e=>change({[k]:+e.target.value})}/>
        </label>)}
        </div></details>
        <details className="pickbox">
          <summary><b>{l.budget}</b><span className="chg">{costs.length ? total===null?l.unknown:total+' Credits' : '+'}</span></summary>
          <div className={css.settings}>
            <p className="note">{costs.length?l.estimate:l.empty}</p>
            {costs.map((c,i)=><p key={i}>
              <b>{l.block} {i+1} · {c.split?l.split:c.credits===null?l.unknown:c.credits+' Credits'}</b><br/>
              {[c.name,c.resolution,c.seconds+' s'+(c.billed?' → '+c.billed+' s':'')].filter(Boolean).join(' · ')}
            </p>)}
          </div>
        </details>
      </div>
    </div>
    <StudioMovie disabled={failed} size={size} setSize={setSize} key={JSON.stringify([aspect,rigs])} rigs={rigs} aspect={aspect} labels={l} onStart={()=>setPlaying(false)}/>
    <p className="note">{l.hint} {l.save}</p>
    <div className={css.row}>
      <button type="button" className="btn ghost" onClick={()=>{setPlaying(false);setProgress(0);change(suggestedRig(shot))}}>{l.reset}</button>
      <button type="button" className="btn ghost" onClick={download}>{l.export}</button>
    </div>
  </div>
}
