'use client'

import { useEffect, useRef, useState } from 'react'
import { paintPhoto, photoBounds, safeAnchor, type PhotoShot, type Point } from '@/lib/photo-motion'
import type { MovieSize } from '@/lib/studio-quality'
import type de from '@/app/[lang]/dictionaries/de.json'
import { StudioMovie } from './StudioMovie'
import css from './VirtualStudio.module.css'

type Labels=typeof de.studio
type Shot=PhotoShot & {name:string}
type Mode='from'|'to'|'foreground'|'anchor'

async function readPhoto(file:File):Promise<Shot>{
  const bitmap=await createImageBitmap(file)
  try {
    const source=document.createElement('canvas')
    const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height))
    source.width=Math.max(1,Math.round(bitmap.width*scale))
    source.height=Math.max(1,Math.round(bitmap.height*scale))
    const ctx=source.getContext('2d')
    if(!ctx)throw new Error('Canvas unavailable')
    ctx.drawImage(bitmap,0,0,source.width,source.height)
    if(source.height>=source.width*1.85){
      const bounds=photoBounds(source.width,source.height,ctx.getImageData(0,0,source.width,source.height).data)
      if(bounds.top){
        const cropped=ctx.getImageData(0,bounds.top,source.width,bounds.height)
        source.height=bounds.height
        ctx.putImageData(cropped,0,0)
      }
    }
    return {source,name:file.name,seconds:3,from:[.5,.5,1],to:[.5,.5,1.22],foreground:[]}
  }finally{bitmap.close()}
}

export function PhotoStudio({format,labels:l}:{format:string;labels:Labels}){
  const [a,b]=format.split(':').map(Number)
  const aspect=a/b
  const [shots,setShots]=useState<Shot[]>([])
  const [index,setIndex]=useState(0)
  const [mode,setMode]=useState<Mode>('to')
  const [size,setSize]=useState<MovieSize>('hd')
  const [progress,setProgress]=useState(1)
  const [version,setVersion]=useState(0)
  const [busy,setBusy]=useState(false)
  const [failed,setFailed]=useState(false)
  const edit=useRef<HTMLCanvasElement>(null)
  const monitor=useRef<HTMLCanvasElement>(null)
  const shot=shots[index]
  const valid=(s:Shot)=>!s.foreground.length || !!safeAnchor(s.foreground,s.anchor)

  useEffect(()=>{
    const canvas=edit.current
    const ctx=canvas?.getContext('2d')
    if(!shot || !canvas || !ctx)return
    const {source,foreground}=shot
    canvas.width=source.width
    canvas.height=source.height
    ctx.drawImage(source,0,0)
    const r=canvas.width/65
    ctx.lineWidth=r*.32
    ctx.strokeStyle='white'
    ctx.fillStyle='rgba(213,168,77,.36)'
    ctx.beginPath()
    for(const [x,y] of foreground)ctx.lineTo(x*canvas.width,y*canvas.height)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    function mark(c:CanvasRenderingContext2D,x:number,y:number,color:string){
      c.fillStyle=color
      c.beginPath()
      c.arc(x*c.canvas.width,y*c.canvas.height,r,0,Math.PI*2)
      c.fill()
      c.stroke()
    }
    for(const [x,y] of foreground)mark(ctx,x,y,'#b08a3e')
    const aim=mode==='from'||mode==='to'?shot[mode]:shot.anchor??safeAnchor(foreground)
    if(aim)mark(ctx,aim[0],aim[1],'#1f6e68')
  },[shot,mode])
  useEffect(()=>{
    if(shot && monitor.current)paintPhoto(monitor.current,shot,progress)
  },[shot,progress,aspect])

  function update(next:Shot[],selected=index){
    setShots(next)
    setIndex(selected)
    setVersion(v=>v+1)
  }
  function change(patch:Partial<Shot>){
    update(shots.map((s,i)=>i===index?{...s,...patch}:s))
  }
  function reorder(step:number){
    const next=shots.slice()
    next.splice(index,1)
    next.splice(index+step,0,shot)
    update(next,index+step)
  }
  function choose(x:number,y:number){
    const p:Point=[x,y]
    if(mode==='foreground')change({foreground:[...shot.foreground,p]})
    else if(mode==='anchor')change({anchor:p})
    else {
      change({[mode]:[x,y,shot[mode][2]]})
      setProgress(mode==='to'?1:0)
    }
  }
  return <details className={`pickbox ${css.studio}`}>
    <summary><b>{l.photos}</b><span className="lab">{format} · {shots.length}</span><span className="chg">⌄</span></summary>
    <div className={css.body}>
      <p className="note">{l.localPhotos}</p>
      <input type="file" aria-label={l.photos} accept="image/jpeg,image/png,image/webp" multiple disabled={busy}
        onChange={async e=>{
          const files=Array.from(e.target.files??[])
          e.target.value=''
          if(!files.length)return
          setBusy(true)
          setFailed(false)
          try{
            const next=shots.slice()
            for(const file of files)next.push(await readPhoto(file))
            update(next,shots.length)
          }catch{setFailed(true)}finally{setBusy(false)}
        }}/>
      {failed && <p role="alert">{l.photoError}</p>}
      {shot && <>
        <fieldset className={css.editor} disabled={busy}>
          <div className={css.row}>
            <select className="input" value={index} aria-label={l.shot} onChange={e=>setIndex(+e.target.value)}>
              {shots.map((s,i)=><option key={i} value={i}>{i+1} · {s.name}</option>)}
            </select>
            <button type="button" className="btn ghost" aria-label={l.earlier} disabled={!index} onClick={()=>reorder(-1)}>←</button>
            <button type="button" className="btn ghost" aria-label={l.later} disabled={index===shots.length-1} onClick={()=>reorder(1)}>→</button>
            <button type="button" className="btn ghost" onClick={()=>update(shots.filter(s=>s!==shot),Math.max(0,index-1))}>{l.removePhoto}</button>
          </div>
          <div className={css.grid}>
            <div>
              <p className="note">{l.trace}</p>
              <select aria-label={l.editPhoto} value={mode} className="input" onChange={e=>{
                const m=e.target.value as Mode
                setMode(m)
                if(m==='to'||m==='from')setProgress(m==='to'?1:0)
              }}>
                {(['from','to','foreground','anchor'] as const).map(m=><option key={m} value={m}>{l[m]}</option>)}
              </select>
              <canvas ref={edit} className={css.trace} aria-label={l.editPhoto}
                onClick={e=>{
                  if(busy)return
                  const box=e.currentTarget.getBoundingClientRect()
                  choose((e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height)
                }}/>
              {mode==='from'||mode==='to'?<label>Zoom · {shot[mode][2].toFixed(2)}×
                <input type="range" min={1} max={2.5} step={.01} value={shot[mode][2]} onChange={e=>{
                  change({[mode]:[shot[mode][0],shot[mode][1],+e.target.value]})
                  setProgress(mode==='to'?1:0)
                }}/></label>:<div className={css.row}>
                  <button type="button" className="btn ghost" onClick={()=>change({foreground:shot.foreground.slice(0,-1)})}>{l.undoPoint}</button>
                  <button type="button" className="btn ghost" onClick={()=>change({foreground:[],anchor:undefined})}>{l.reset}</button>
                </div>}
            </div>
            <div>
              <h3>{l.shot} {index+1}</h3>
              <div className={css.monitor}>
                <canvas width={Math.round(640*Math.min(1,aspect))} height={Math.round(640/Math.max(1,aspect))}
                  ref={monitor} style={{width:'100%',maxWidth:aspect*400}}/>
              </div>
              <label>{l.position} · {Math.round(progress*100)}%
                <input type="range" min={0} max={1} step={.01} value={progress} onChange={e=>setProgress(+e.target.value)}/>
              </label>
              <label>{l.duration} · {shot.seconds} s
                <input type="range" min={.5} max={10} step={.5} value={shot.seconds} onChange={e=>change({seconds:+e.target.value})}/>
              </label>
            </div>
          </div>
        </fieldset>
        {shots.every(valid)?
          <StudioMovie key={version} size={size} setSize={setSize} disabled={busy} rigs={shots} aspect={aspect} labels={l} onStart={()=>{}}/>:
          <p role="status">{l.checkMask} {shots.map((s,i)=>valid(s)?null:i+1).filter(Boolean).join(', ')}</p>}
      </>}
    </div>
  </details>
}
