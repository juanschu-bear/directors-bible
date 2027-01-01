import type { ReactNode } from 'react'

/* The examples in the toolbox. They move with CSS alone, so they also run without JavaScript, and stand still for whoever wants less motion. */
const IMG = '/series/toolbox/'
const at = (name: string) => ({ backgroundImage: `url(${IMG}${name})` })
const Fill = ({ img, move = '' }: { img: string; move?: string }) => <i className={`fill ${move}`} style={at(img)} />
const Pill = ({ children, y = '50%' }: { children: ReactNode; y?: string }) => <b className="pill" style={{ top: y }}>{children}</b>
const Win = () => <div className="mock"><i /><i /><i /><u /><u /><u /></div>
const Rings = () => <><i className="rv a" /><i className="rv b" /><i className="rv c" /></>
const some = (n: number, f: (k: number) => ReactNode = (k) => <i key={k} />) => Array.from({ length: n }, (_, k) => f(k))
const bars = (n: number, from: number, span: number) => some(n, (k) => <i key={k} style={{ height: `${from + (k * 37) % span}%` }} />)

/** Upright examples that move; every other upright one is a picture. */
const TALL: Record<string, ReactNode> = {
  zoom: <Fill img="me.jpg" move="zoom" />,
  behind: <><Fill img="me.jpg" /><b className="behind">REFORMAR</b><Fill img="me-cut.webp" /></>,
  circle: <><Fill img="scene.jpg" move="pan" /><i className="bubble" style={at('me.jpg')} /></>,
  split: <><i className="half up" style={at('scene.jpg')} /><i className="half low" style={at('me.jpg')} /><Pill>ELLOS ESCUCHAN</Pill></>,
  card: <><Win /><Pill y="47%">reformar</Pill><i className="pipcard" style={at('me.jpg')} /></>,
  broll: <Fill img="broll.jpg" move="zoom" />,
  made: <><Fill img="made.jpg" move="zoom" /><b className="play" /></>,
  photo: <i className="photo" style={at('me2.jpg')} />,
  ui: <div className="prof"><i className="av" style={at('me.jpg')} /><b>Juan Schubert</b><u /><u /><u /><em /><em /><em /></div>,
  product: <div className="scr"><div className="page"><u /><u className="w6" /><i /><u /><u className="w4" /><i /><u /><u className="w6" /></div></div>,
  words: <><Fill img="me.jpg" /><span className="wbw"><b>aquí</b><b>se puede</b><b>reformar</b><b>algo</b></span></>,
  controls: <div className="sws"><p><i /></p><p><i /></p><p><i /></p></div>,
}
/** Flat examples for cut and sound. */
const STRIP: Record<string, ReactNode> = {
  pauses: <div className="tl"><i /><s /><i /><s /><i /><i /><s /><i /></div>,
  series: <div className="len"><i><b>92 s</b></i><i className="sh"><b>30 s</b></i></div>,
  formats: <div className="fmt"><i className="p" style={at('me.jpg')} /><i className="q" style={at('me.jpg')} /><i className="l" style={at('me.jpg')} /></div>,
  lengths: <div className="lng"><i><b>60 s</b></i><i><b>30 s</b></i><i><b>15 s</b></i></div>,
  look: <div className="lok"><i style={at('me2.jpg')} /><i style={at('me2.jpg')} /></div>,
  check: <div className="chk">{some(6, (k) => <i key={k} style={{ ...at(['me.jpg', 'scene.jpg', 'me2.jpg', 'broll.jpg', 'me.jpg', 'made.jpg'][k]), animationDelay: `${k * .5}s` }}><u style={{ animationDelay: `${k * .5}s` }} /></i>)}</div>,
  beat: <div className="beat">{some(8, (k) => <i key={k} style={{ animationDelay: `${k * .4}s` }} />)}</div>,
  sfx: <div className="wave">{bars(28, 20, 70)}<b style={{ left: '22%' }} /><b style={{ left: '57%' }} /><b style={{ left: '81%' }} /></div>,
  duck: <div className="duck"><i /><b /></div>,
  voice: <div className="voc"><span>{bars(16, 14, 40)}</span><em /><span>{bars(16, 30, 70)}</span></div>,
  loud: <div className="lufs"><i /><b>−14</b></div>,
  langs: <div className="langs"><b>reformar algo</b><b>etwas neu formen</b><b>reshape something</b></div>,
}
/** Tall examples on a dark stage instead of a recording. */
const DARK = new Set(['card', 'photo', 'ui', 'product', 'controls'])

export function ToolDemo({ id, wide }: { id: string; wide?: boolean }) {
  if (id in STRIP) return <div className="viz" aria-hidden="true">{STRIP[id]}</div>
  if (wide) return <i className="shot" style={at(`${id}.jpg`)} aria-hidden="true" />
  if (id === 'remake') return <div className="pair" aria-hidden="true"><div className="ph dk"><Rings /></div><b className="arrow" /><div className="ph dk own"><Rings /></div></div>
  return <div className={`ph${DARK.has(id) ? ' dk' : ''}`} aria-hidden="true">{TALL[id] ?? <Fill img={`${id}.jpg`} />}</div>
}
/** 1 recording in 4 ways, 1 after the other. */
export const PhoneDemo = () => (
  <div className="ph big" aria-hidden="true">
    <div className="ly"><Fill img="me.jpg" move="zoom" /><Pill y="78%">aquí se puede</Pill></div>
    <div className="ly">{TALL.split}</div>
    <div className="ly dk">{TALL.card}</div>
    <div className="ly"><Fill img="bigword.jpg" /></div>
  </div>
)
/** Pictures the moving examples use beside the ones named after their tool. */
export const DEMO_IMAGES = ['me.jpg', 'me2.jpg', 'me-cut.webp', 'scene.jpg', 'bigword.jpg', 'made.jpg', 'broll.jpg']
export const MOVING = [...Object.keys(TALL), ...Object.keys(STRIP), 'remake']
