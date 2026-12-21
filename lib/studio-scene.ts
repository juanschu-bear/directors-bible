import * as T from 'three'
import { pose, type Rig } from './previs'

/** One metre per unit. Generic blocking only, no reconstruction or external textures. */
export function createStage(canvas: HTMLCanvasElement, aspect: number) {
  const renderer = new T.WebGLRenderer({canvas, antialias:true})
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(45,aspect,.04,60)
  const width = Math.round(Math.min(1120,1120*aspect))
  renderer.setSize(width,Math.round(width/aspect),false)
  scene.background = new T.Color(0x102126)
  scene.fog = new T.Fog(0x102126,7,23)
  function prop(shape:T.BufferGeometry, color:number, x:number,y:number,z:number) {
    const mesh = new T.Mesh(shape,new T.MeshStandardMaterial({color,roughness:.65}))
    mesh.position.set(x,y,z)
    scene.add(mesh)
    return mesh
  }
  prop(new T.BoxGeometry(32,.1,32),0x22343a,0,-.055,0)
  scene.add(new T.GridHelper(32,32,0xc5ac78,0x446268))
  for (const side of [-1,1]) {
    for(let i=0;i<5;i++) {
      const x=side*2.7,z=4-i*2.4
      prop(new T.BoxGeometry(.4,4,.4),0x315e61,x,2,z)
      prop(new T.BoxGeometry(.44,.07,.44),0xffcf88,x,1.5,z)
    }
    prop(new T.BoxGeometry(.45,1.2,.45),0x4c8381,side*1.6,.6,1.6)
  }
  prop(new T.CylinderGeometry(.68,.72,.08,48),0xb68451,0,.04,0)
  prop(new T.CapsuleGeometry(.29,.83,8,24),0xdd9248,0,.78,0)
  prop(new T.SphereGeometry(.21,32,20),0xffce88,0,1.72,0)
  const ring=prop(new T.TorusGeometry(1.52,.025,8,90),0xc59561,0,1.68,-3.3)
  ring.scale.x=.85
  scene.add(new T.HemisphereLight(0xfff7e6,0xa0bfde,1.65))
  const key=new T.DirectionalLight(0xffefd5,2.4)
  key.position.set(-4,6,3)
  scene.add(key)
  const rim=new T.PointLight(0x9fe5ed,35)
  rim.position.set(1,3,-2)
  scene.add(rim)
  return {
    draw(rig:Rig,t:number) {
      const p=pose(rig,t)
      camera.position.set(p.x,p.y,p.z)
      camera.lookAt(p.aimX,p.aimY,0)
      camera.fov=T.MathUtils.radToDeg(2*Math.atan(18/(Math.max(1,aspect)*p.lens)))
      camera.updateProjectionMatrix()
      renderer.render(scene,camera)
    },
    dispose(){
      scene.traverse(o=>{
        if(o instanceof T.Mesh || o instanceof T.GridHelper){
          o.geometry.dispose()
          for(const m of [o.material].flat()) m.dispose()
        }
      })
      renderer.dispose()
    }
  }
}
