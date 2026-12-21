import * as T from 'three'
import { pose, type Rig } from './previs'

/** One metre per unit. Generic blocking only, no reconstruction or external textures. */
export function createStage(canvas: HTMLCanvasElement, aspect: number, longEdge=1120) {
  const renderer = new T.WebGLRenderer({canvas, antialias:true})
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(45,aspect,.04,60)
  const width = 2*Math.round(Math.min(longEdge,longEdge*aspect)/2)
  renderer.setSize(width,2*Math.round(width/aspect/2),false)
  const skyMaterial=new T.ShaderMaterial({
    side:T.BackSide,
    uniforms:{horizon:{value:new T.Color()},zenith:{value:new T.Color()}},
    vertexShader:`varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir;
      uniform vec3 horizon,zenith;
      void main(){
        gl_FragColor=vec4(mix(horizon,zenith,smoothstep(-.06,.52,normalize(dir).y)),1.);
        #include <colorspace_fragment>
      }`
  })
  scene.add(new T.Mesh(new T.SphereGeometry(38,32,20),skyMaterial))
  scene.fog = new T.Fog(0x102126,6,20)
  function prop(shape:T.BufferGeometry, color:number, x:number,y:number,z:number) {
    const mesh = new T.Mesh(shape,new T.MeshStandardMaterial({color,roughness:.65}))
    mesh.position.set(x,y,z)
    scene.add(mesh)
    return mesh
  }
  prop(new T.BoxGeometry(40,.1,40),0x445556,0,-.055,0)
  scene.add(new T.GridHelper(40,40,0xc5ac78,0x697778))
  // Nested proscenium arches give visible parallax at different depths.
  const brass=0xe6b972
  for(let i=0;i<5;i++){
    const z=-1.6-i*2.35, r=1.65+i*.12
    for(const [radius,tube,color] of [[r,.23,0x224448],[r-.205,.024,brass],[r+.21,.018,brass]]){
      prop(new T.TorusGeometry(radius,tube,16,96,Math.PI),color,0,1.85,z)
      for(const side of [-1,1]){
        prop(new T.CylinderGeometry(tube,tube,1.85,24),color,side*radius,.925,z)
      }
    }
    for(const side of [-1,1]){
      const x=side*(r+.55)
      prop(new T.BoxGeometry(.4,12,.45),0x294849,x,3,z)
      for(let j=0;j<4;j++)prop(new T.BoxGeometry(.024,12,.06),brass,x-.15+j*.1,3,z+.225)
      prop(new T.CylinderGeometry(.28,.29,.12,32),brass,side*r,.06,z)
    }
  }
  const halo=prop(new T.CircleGeometry(3,96),0xffffff,0,2,-12)
  halo.material.emissiveIntensity=1
  halo.material.color.set(0)
  prop(new T.CylinderGeometry(.7,.74,.05,80),brass,0,.025,0)
  prop(new T.CylinderGeometry(.69,.69,.012,80),0x193533,0,.056,0)
  // Articulated scale figure, with the feet planted on the mark.
  const ivory=0xefe3c9, joint=0x976438
  function oval(x:number,y:number,z:number,w:number,h:number,d:number,color=ivory){
    const part=prop(new T.SphereGeometry(1,28,20),color,x,y,z)
    part.scale.set(w,h,d)
    return part
  }
  oval(0,1.68,0,.112,.147,.122)
  oval(0,1.635,.045,.093,.106,.091)
  oval(0,1.66,.135,.018,.032,.024)
  oval(0,1.515,0,.064,.092,.064,joint)
  oval(0,1.315,0,.214,.22,.123)
  oval(0,1.108,0,.145,.16,.099,joint)
  oval(0,.989,0,.178,.137,.121)
  for(const side of [-1,1]){
    oval(side*.108,1.66,0,.015,.031,.018)
    oval(side*.198,1.41,0,.074,.076,.084,joint)
    oval(side*.242,1.256,0,.061,.16,.066).rotation.z=side*.19
    oval(side*.268,1.1,0,.05,.05,.05,joint)
    oval(side*.274,.963,.027,.049,.14,.054).rotation.x=-.19
    oval(side*.271,.795,.057,.032,.081,.05)
    oval(side*.112,.751,0,.082,.211,.091).rotation.z=side*.07
    oval(side*.127,.534,0,.064,.064,.066,joint)
    oval(side*.139,.331,-.009,.063,.193,.068).rotation.z=side*.06
    oval(side*.15,.12,.038,.071,.058,.129).rotation.y=side*.15
  }
  const fill=new T.HemisphereLight(0xfff7e6,0xa0bfde,1.6)
  const key=new T.DirectionalLight(0xffefd5,2.4)
  key.position.set(-4,6,3)
  const rim=new T.PointLight(0xffcd86,42)
  rim.position.set(1,3,-2)
  scene.add(fill,key,rim)
  const looks={
    day:[0xbfd9d8,0xfff4df,0xeaffff,1.65,2.6],
    gold:[0xffce95,0xffcb87,0xffde9c,1.25,3],
    night:[0x153753,0x97bdff,0x9be8ff,.55,1.25]
  }
  return {
    draw(rig:Rig,t:number) {
      const [sky,sun,back,ambient,intensity]=looks[rig.light??'day']
      skyMaterial.uniforms.horizon.value.set(sky)
      skyMaterial.uniforms.zenith.value.set(rig.light==='night'?0x040a18:0x264457)
      scene.fog!.color.set(sky)
      halo.material.emissive.set(back)
      key.color.set(sun)
      rim.color.set(back)
      key.intensity=intensity
      fill.intensity=ambient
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
