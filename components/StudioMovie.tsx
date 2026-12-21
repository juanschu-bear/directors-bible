'use client'

import { useEffect, useRef, useState } from 'react'
import type { Rig } from '@/lib/previs'
import type de from '@/app/[lang]/dictionaries/de.json'

export function StudioMovie({rigs,aspect,labels:l,onStart}:{
  rigs:Rig[];aspect:number;labels:typeof de.studio;onStart:()=>void
}){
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
      const file=await studioMovie(rigs,aspect,controller.signal,setPercent)
      if(!controller.signal.aborted)setUrl(URL.createObjectURL(file))
    }catch{
      if(!controller.signal.aborted)setFailed(true)
    }finally{
      job.current=null
      setPercent(null)
    }
  }

  if(url)return <a className="btn primary" href={url} download="directors-os-preview.mp4">{l.saveMovie}</a>
  if(percent!==null)return <button type="button" className="btn ghost" onClick={()=>job.current?.abort()}>{percent}% · {l.cancelMovie}</button>
  return <>
    <button type="button" className="btn primary" onClick={render}>{l.movie}</button>
    {failed && <p className="note" role="alert">{l.movieError}</p>}
  </>
}
