'use client'

import { useEffect, useRef, useState } from 'react'
import { movieProfile, movieSizes, type MovieSize } from '@/lib/studio-quality'
import css from './VirtualStudio.module.css'
import type { PhotoShot } from '@/lib/photo-motion'
import type { Rig } from '@/lib/previs'
import type de from '@/app/[lang]/dictionaries/de.json'

export function StudioMovie({rigs,aspect,labels:l,onStart,size,setSize,disabled}:{
  size:MovieSize;setSize:(size:MovieSize)=>void;disabled:boolean
  rigs:Rig[] | PhotoShot[];aspect:number;labels:typeof de.studio;onStart:()=>void
}){
  const title=rigs.length && 'source' in rigs[0]?l.photoMovie:l.movie
  const job=useRef<AbortController|null>(null)
  const [percent,setPercent]=useState<number|null>(null)
  const [failed,setFailed]=useState(false)
  const [url,setUrl]=useState('')
  useEffect(()=>()=>{job.current?.abort()},[])
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url])

  async function render(){
    if(job.current)return
    const controller=new AbortController()
    job.current=controller
    setFailed(false)
    setPercent(0)
    onStart()
    try {
      const {studioMovie}=await import('@/lib/studio-movie')
      const file=await studioMovie(rigs,aspect,size,controller.signal,setPercent)
      if(!controller.signal.aborted)setUrl(URL.createObjectURL(file))
    }catch{
      if(!controller.signal.aborted)setFailed(true)
    }finally{
      job.current=null
      setPercent(null)
    }
  }

  return <section className={css.movie} aria-label={title}>
    <div className={css.row}>
      <label className={css.quality}>{l.quality}
        <select className="input" value={size} disabled={percent!==null}
          onChange={e=>{setSize(e.target.value as MovieSize);setUrl('');setFailed(false)}}>
          {movieSizes.map(key=>{
            const {width,height}=movieProfile(key,aspect)
            return <option key={key} value={key}>{key==='draft'?l.quick:key==='hd'?'HD':'Full HD'} · {width} × {height}</option>
          })}
        </select>
      </label>
      {disabled ? null : url ? <a className="btn primary" href={url} download={`directors-os-${size}.mp4`}>{l.saveMovie}</a> :
        percent!==null ? <button type="button" className="btn ghost" onClick={()=>job.current?.abort()}>{percent}% · {l.cancelMovie}</button> :
        <button type="button" className="btn primary" onClick={render}>{title}</button>}
    </div>
    {percent!==null && <progress aria-label={title} value={percent} max={100}/>}
    {url && <video src={url} aria-label={title} playsInline muted controls preload="metadata"/>}
    {failed && <p className="note" role="alert">{l.movieError}</p>}
  </section>
}
