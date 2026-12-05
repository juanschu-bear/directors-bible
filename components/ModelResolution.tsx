'use client'

import { useState } from 'react'

type Model = { id: string; name: string; resolutions: string[]; maxDuration?: number }

// Model and resolution belong together: the resolution list always shows what the chosen model really offers.
export function ModelResolution({ models, model, resolution, labels, id }: { models: Model[]; model: string; resolution: string; labels: { model: string; resolution: string; hint: string }; id: string }) {
  const [m, setM] = useState(models.some((x) => x.id === model) ? model : models[0].id)
  const list = models.find((x) => x.id === m)?.resolutions ?? []
  const [r, setR] = useState(list.includes(resolution) ? resolution : list[0] ?? '')
  return (
    <>
      <div className="field">
        <label htmlFor={`m-${id}`}>{labels.model}</label>
        <select className="input" id={`m-${id}`} name="model" value={m} onChange={(e) => { const next = models.find((x) => x.id === e.target.value)?.resolutions ?? []; setM(e.target.value); setR(next.includes(r) ? r : next[0] ?? '') }}>
          {models.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`r-${id}`}>{labels.resolution}</label>
        <select className="input" id={`r-${id}`} name="resolution" value={r} onChange={(e) => setR(e.target.value)}>
          {list.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <span className="note">{labels.hint}</span>
      </div>
    </>
  )
}
