export type Point = [number,number]
export type PhotoView = [number,number,number] // normalized aim X, Y, cover zoom
export type PhotoShot = {
  source:HTMLCanvasElement
  seconds:number
  from:PhotoView
  to:PhotoView
  foreground:Point[]
  anchor?:Point
}

const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v))
export function framing(width:number,height:number,aspect:number,from:PhotoView,to:PhotoView,t:number){
  const u=clamp(t,0,1)
  const k=.48*u+.52*u*u*(3-2*u)
  const zoom=Math.max(1,from[2]*(to[2]/from[2])**k)
  const w=Math.min(width,height*aspect)/zoom
  const h=w/aspect
  const x=clamp((from[0]+(to[0]-from[0])*k)*width-w/2,0,width-w)
  const y=clamp((from[1]+(to[1]-from[1])*k)*height-h/2,0,height-h)
  return {x,y,w,h,k}
}

// A point inside every inward half-plane lets the near surface expand
// without exposing its old silhouette. Reject crossed and concave outlines
// when the requested centre would reveal a hole.
export function safeAnchor(points:Point[],preferred?:Point):Point|null{
  if(points.length<3)return null
  const n=points.length
  const center:Point=preferred??[points.reduce((s,p)=>s+p[0],0)/n,points.reduce((s,p)=>s+p[1],0)/n]
  const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  let side=0
  for(let i=0;i<n;i++){
    const a=points[i],b=points[(i+1)%n]
    const d=cross(a,b,center)
    if(Math.abs(d)<1e-8 || side*d<0)return null
    side=Math.sign(d)
    for(let j=i+2;j<n;j++){
      if(i===0 && j===n-1)continue
      const c=points[j],e=points[(j+1)%n]
      if(cross(a,b,c)*cross(a,b,e)<=0 && cross(c,e,a)*cross(c,e,b)<=0)return null
    }
  }
  return center
}

export function paintPhoto(canvas:HTMLCanvasElement,shot:PhotoShot,t:number){
  const ctx=canvas.getContext('2d',{alpha:false})
  if(!ctx)throw new Error('Canvas unavailable')
  const {source,from,to,foreground}=shot
  const {width,height}=source
  const {x,y,w,h,k}=framing(width,height,canvas.width/canvas.height,from,to,t)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(source,x,y,w,h,0,0,canvas.width,canvas.height)
  const center=safeAnchor(foreground,shot.anchor)
  if(!center)return
  // Project a second, nearer plane about its vanishing point. Always
  // draw the original behind it, without filling pixels or stretching edges.
  const scale=1+.13*(from[2]>to[2]?1-k:k)
  ctx.save()
  ctx.scale(canvas.width/w,canvas.height/h)
  ctx.translate(-x+center[0]*width*(1-scale),-y+center[1]*height*(1-scale))
  ctx.scale(scale,scale)
  ctx.beginPath()
  for(const [a,b] of foreground)ctx.lineTo(a*width,b*height)
  ctx.closePath()
  ctx.clip()
  ctx.drawImage(source,0,0)
  ctx.restore()
}

// A phone screenshot can contain a white home indicator in the lower bar.
// Only trim deep, matching black bands on portrait captures.
export function photoBounds(width:number,height:number,pixels:Uint8ClampedArray){
  const full={top:0,height}
  if(height<1.85*width)return full
  function black(y:number){
    let bright=0
    for(let x=0;x<width;x++){
      const i=(y*width+x)*4
      if(pixels[i]>10 || pixels[i+1]>10 || pixels[i+2]>10)bright++
    }
    return bright<=width*.015
  }
  let top=0
  while(top<height*.35 && black(top))top++
  if(top<height*.06 || top>=height*.35)return full
  let bottom=Math.floor(height*.04)
  while(bottom<height*.35 && black(height-bottom-1))bottom++
  if(Math.abs(top-bottom)>height*.008)return full
  return {top:top+1,height:height-top-bottom-2}
}
