// Words behind the head, inside isolated compute. The person is cut out frame by frame with Robust Video Matting (the official ONNX model,
// run through onnxruntime-node as its documentation shows: src [1,3,H,W] in 0..1, 4 recurrent states that start as zeros [1,1,1,1] and
// are fed back every frame, downsample_ratio by the size of the picture). The word is laid into the picture between the room and the
// person: where the person stands the word is hidden, and the person's soft shadow falls on it.
//
// Everything happens in the frame's own colours (YUV): only the pixels of the word change, every other pixel of the piece stays exactly
// as it was, and the piece is encoded again with the same settings and colour tags as every other piece, so they still join without a seam.

/** The model file and its checksum: the platform carries it, nothing is downloaded while a film is cut. */
export const MATTING_MODEL = { file: 'assets/models/rvm_mobilenetv3_fp32.onnx', sha256: '88d4531297118f595bf2fd60f6f566aec2e559393802d1f436c380f0cbbd2828' }
/** The runtime that runs the model, installed into the compute only when a film has words behind the head. */
export const MATTING_RUNTIME = 'onnxruntime-node@1.31.1'

export const behindCode = String.raw`
// The head covers the lowest third of the word; the word keeps a margin to the top of the frame.
const BEHIND={overlap:0.32,margin:0.0375,least:0.08,smallest:0.04,fadeIn:0.22,fadeOut:0.2,rise:0.08,shade:0.45,color:[255,250,240]};
const behindEase=(k)=>1-Math.pow(1-Math.max(0,Math.min(1,k)),3);
// The model's own guidance: about 0.25 for 1080p, 0.375 for 720p, 1 for small pictures, 0.125 for 4K.
const behindRatio=(W,H)=>{const m=Math.max(W,H);return m<=640?1:m<=1280?0.375:m<=1920?0.25:0.125};
// The colour tags of a piece, read from its own description, so the new piece carries the same ones.
const behindTags=(ff,file)=>{
 const e=spawnSync(ff,['-hide_banner','-i',file],{encoding:'utf8'}).stderr||'';
 const m=/Video:[^\n]*?yuv420p\(([^)]*)\)/.exec(e);const t=m?m[1].split(',').map((x)=>x.trim()).filter((x)=>x&&x!=='progressive'):[];
 const range=t.includes('pc')?'pc':t.includes('tv')?'tv':null,c=t.find((x)=>x!=='pc'&&x!=='tv');
 const [space,prim,trc]=c?(c.includes('/')?c.split('/'):[c,c,c]):[null,null,null];
 const args=[];if(range)args.push('-color_range',range);if(space)args.push('-colorspace',space);if(prim)args.push('-color_primaries',prim);if(trc)args.push('-color_trc',trc);
 return {args,full:range==='pc',b709:!space||space.startsWith('bt709')};
};
// The frames of a piece, 1 at a time, in its own YUV 4:2:0.
async function* behindFrames(ff,file,W,H){
 const size=W*H*3/2,c=spawn(ff,['-hide_banner','-loglevel','error','-i',file,'-f','rawvideo','-pix_fmt','yuv420p','-'],{stdio:['ignore','pipe','ignore']});
 let f=Buffer.allocUnsafe(size),at=0;
 try{for await(const chunk of c.stdout){let o=0;while(o<chunk.length){const n=Math.min(size-at,chunk.length-o);chunk.copy(f,at,o,o+n);at+=n;o+=n;if(at===size){yield f;f=Buffer.allocUnsafe(size);at=0}}}}
 finally{c.kill('SIGKILL')}
}
// The word as a tight picture with its own transparency, drawn with the caption font.
const behindGlyph=(ff,text,size)=>{
 const cw=Math.ceil(size*(text.length*0.8+1)),ch=Math.ceil(size*1.6);
 fs.writeFileSync('behind-word.txt',text);
 const raw=execFileSync(ff,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=black@0.0:s='+cw+'x'+ch+',format=rgba','-vf','drawtext=fontfile=fonts/anton.ttf:textfile=behind-word.txt:fontsize='+size+':fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2','-frames:v','1','-f','rawvideo','-pix_fmt','rgba','-'],{maxBuffer:cw*ch*4+4096});
 let x0=cw,x1=-1,y0=ch,y1=-1;
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)if(raw[(y*cw+x)*4+3]>0){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
 if(x1<0)return null;
 const w=x1-x0+1,h=y1-y0+1,a=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)a[y*w+x]=raw[((y+y0)*cw+x+x0)*4+3];
 return {w,h,a};
};
// As big as fits: the width of the frame, and the room above the head so the head covers only the lowest third.
const behindFit=(ff,text,W,room)=>{
 const ref=200,g0=behindGlyph(ff,text,ref);if(!g0)return null;
 let size=Math.floor(Math.min(ref*W*0.9/g0.w,ref*room/g0.h,W*0.5));
 for(let n=0;n<8&&size>=24;n++){const g=behindGlyph(ff,text,size);if(!g)return null;if(g.w<=W*0.92&&g.h<=room)return g;size=Math.floor(size*0.96)}
 return null;
};
// A soft copy of the person (3 box passes, close to a gaussian), only over the stretch of the frame it is needed for.
// a holds the rows r0 to r1 of the person's matte, the only rows the word and its shadow ever touch.
const behindSoft=(a,W,H,r0,r1,x0,y0,w,h,r)=>{
 const ex0=Math.max(0,x0-3*r),ey0=Math.max(0,y0-3*r),ex1=Math.min(W,x0+w+3*r),ey1=Math.min(H,y0+h+3*r),ew=Math.max(1,ex1-ex0),eh=Math.max(1,ey1-ey0);
 let s=new Float32Array(ew*eh),t=new Float32Array(ew*eh);
 for(let y=0;y<eh;y++)for(let x=0;x<ew;x++){const X=ex0+x,Y=ey0+y;s[y*ew+x]=X<W&&Y>=r0&&Y<r1?a[(Y-r0)*W+X]:0}
 const pass=(src,dst,len,count,stride,step)=>{for(let c=0;c<count;c++){const base=c*stride;let sum=0;for(let i=-r;i<=r;i++)sum+=src[base+Math.max(0,Math.min(len-1,i))*step];for(let i=0;i<len;i++){dst[base+i*step]=sum/(2*r+1);sum+=src[base+Math.min(len-1,i+r+1)*step]-src[base+Math.max(0,i-r)*step]}}};
 for(let k=0;k<3;k++){pass(s,t,ew,eh,ew,1);pass(t,s,eh,ew,1,ew)}
 return (X,Y)=>{const x=X-ex0,y=Y-ey0;return x<0||y<0||x>=ew||y>=eh?0:s[y*ew+x]};
};
// The highest row where the person is in the middle of 1 frame, above the highest found so far. Over all frames of the word this gives the
// head's highest point: the head never rises into the word.
const behindTop=(a,W,top)=>{
 const x0=Math.round(W*0.2),x1=Math.round(W*0.8),need=Math.max(4,Math.round(W*0.006));
 for(let y=0;y<top;y++){let c=0;const row=y*W;for(let x=x0;x<x1&&c<need;x++)if(a[row+x]>128)c++;if(c>=need)return y}
 return top;
};
let behindSession=null;
// The person's matte for the frames of 1 word, written to a file frame by frame: a long piece with many words never holds them all in memory.
async function behindMatte(ff,file,W,H,fw,fa,fb,path){
 const ort=require('onnxruntime-node');
 if(!behindSession)behindSession=await ort.InferenceSession.create(fs.readFileSync('matting.onnx'),{intraOpNumThreads:require('node:os').cpus().length});
 const N=W*H,Q=N/4,cw=W/2,x=new Float32Array(3*N),src=new ort.Tensor('float32',x,[1,3,H,W]);
 const tg=behindTags(ff,file),kY=tg.full?1/255:1.164/255,oY=tg.full?0:16,kc=(tg.full?1:1.138)/255;
 const [rv,gu,gv,bu]=tg.b709?[1.5748,0.1873,0.4681,1.8556]:[1.402,0.3441,0.7141,1.772];
 let rec=[0,1,2,3].map(()=>new ort.Tensor('float32',new Float32Array([0]),[1,1,1,1]));
 const dr=new ort.Tensor('float32',new Float32Array([behindRatio(W,H)]),[1]),a=new Uint8Array(N),fd=fs.openSync(path,'w');let i=0,n=0,top=H;
 for await(const f of behindFrames(ff,file,W,H)){
  if(i>=fb)break;
  if(i>=fw){
   for(let y=0;y<H;y++){const cy=(y>>1)*cw;for(let xx=0;xx<W;xx++){const k=y*W+xx,c=cy+(xx>>1),Y=(f[k]-oY)*kY,U=(f[N+c]-128)*kc,V=(f[N+Q+c]-128)*kc;
    const R=Y+rv*V,G=Y-gu*U-gv*V,B=Y+bu*U;x[k]=R<0?0:R>1?1:R;x[N+k]=G<0?0:G>1?1:G;x[2*N+k]=B<0?0:B>1?1:B}}
   const r=await behindSession.run({src,r1i:rec[0],r2i:rec[1],r3i:rec[2],r4i:rec[3],downsample_ratio:dr},['pha','r1o','r2o','r3o','r4o']);
   rec=[r.r1o,r.r2o,r.r3o,r.r4o];
   if(i>=fa){const p=r.pha.data;for(let k=0;k<N;k++){const v=p[k]*255+0.5;a[k]=v<=0?0:v>=255?255:v|0}fs.writeSync(fd,a);top=behindTop(a,W,top);n++}
  }
  i++;
 }
 fs.closeSync(fd);
 return {n,top:top<H?top:-1};
}
/**
 * Lays the words of 1 piece behind the person and writes the piece again. wins: the words of this piece, in seconds of the piece, in order.
 * Gives back for every word whether it is shown, and why not: no person in the frame, or the head too high for a word above it.
 */
async function behindPiece(ff,file,out,wins,W,H){
 const fps=30,N=W*H,Q=N/4,cw=W/2,tg=behindTags(ff,file),s=W/720,r=Math.max(2,Math.round(18*s)),dx=Math.round(14*s),dy=Math.round(10*s);
 // The word's colour in the frame's own colours, and how the person's shadow darkens it.
 const [cr,cg,cb]=BEHIND.color.map((v)=>v/255),kr=tg.b709?0.2126:0.299,kb=tg.b709?0.0722:0.114,Yl=kr*cr+(1-kr-kb)*cg+kb*cb;
 const wY=tg.full?Yl*255:16+219*Yl,wU=(cb-Yl)/(2*(1-kb))*(tg.full?255:224),wV=(cr-Yl)/(2*(1-kr))*(tg.full?255:224),lowY=tg.full?0:16;
 const plan=[],done=[];
 for(const w of wins){
  const fa=Math.round(w.from*fps),fb=Math.round(w.to*fps),fw=Math.max(0,fa-15);
  if(fb-fa<6){done.push({shown:false,why:'short'});continue}
  const full='behind-full.raw',{n,top}=await behindMatte(ff,file,W,H,fw,fa,fb,full);
  const skip=(why)=>{fs.rmSync(full,{force:true});done.push({shown:false,why})};
  if(top<0){skip('person');continue}
  const room=(top-H*BEHIND.margin)/(1-BEHIND.overlap);
  if(room<H*BEHIND.least){skip('room');continue}
  const g=behindFit(ff,w.text,W,room);
  if(!g||g.h<H*BEHIND.smallest){skip('size');continue}
  const x0=Math.round((W-g.w)/2),y0=Math.max(Math.round(H*0.02),Math.round(top+BEHIND.overlap*g.h-g.h));
  // Only the rows the word, its rise and the shadow touch are kept, so the file of every word stays small.
  const r0=Math.max(0,y0-dy-3*r),r1=Math.min(H,y0+g.h+Math.ceil(g.h*BEHIND.rise)+3*r+1),rows=Buffer.alloc((r1-r0)*W),path='behind-w'+plan.length+'.raw';
  const src=fs.openSync(full,'r'),dst=fs.openSync(path,'w');
  for(let j=0;j<n;j++){fs.readSync(src,rows,0,rows.length,j*N+r0*W);fs.writeSync(dst,rows)}
  fs.closeSync(src);fs.closeSync(dst);fs.rmSync(full,{force:true});
  plan.push({fa,fb:fa+n,path,r0,r1,g,x0,y0});
  done.push({shown:true});
 }
 const enc=spawn(ff,['-hide_banner','-loglevel','error','-f','rawvideo','-pix_fmt','yuv420p','-s',W+'x'+H,'-r',String(fps),'-i','-','-i',file,'-map','0:v','-map','1:a?','-c:v','libx264','-preset','ultrafast','-crf','16','-pix_fmt','yuv420p',...tg.args,'-c:a','copy','-y',out],{stdio:['pipe','ignore','pipe']});
 let err='';enc.stderr.on('data',(d)=>{err=(err+d).slice(-2000)});
 const closed=new Promise((ok,bad)=>{enc.on('error',bad);enc.on('close',(code)=>code===0?ok():bad(Error('behind_encode_failed '+err)))});
 let i=0;
 for await(const f of behindFrames(ff,file,W,H)){
  const p=plan.find((x)=>i>=x.fa&&i<x.fb);
  if(p){
   const j=i-p.fa,L=(p.fb-p.fa)/fps,t=j/fps,kin=behindEase(t/BEHIND.fadeIn),op=kin*behindEase((L-t)/BEHIND.fadeOut);
   const g=p.g,yy=p.y0+Math.round((1-kin)*g.h*BEHIND.rise),r0=p.r0,a=Buffer.allocUnsafe((p.r1-r0)*W);
   if(!p.fd)p.fd=fs.openSync(p.path,'r');
   fs.readSync(p.fd,a,0,a.length,j*a.length);
   const shade=behindSoft(a,W,H,r0,p.r1,p.x0-dx,yy-dy,g.w,g.h,r);
   // Luma pixel by pixel; the chroma of every 2x2 block takes the average of its 4 pixels.
   const bx0=p.x0&~1,by0=yy&~1,bx1=Math.min(W,(p.x0+g.w+1)&~1),by1=Math.min(H,(yy+g.h+1)&~1);
   for(let by=Math.max(0,by0);by<by1;by+=2){
    for(let bx=Math.max(0,bx0);bx<bx1;bx+=2){
     let es=0,ms=0;
     for(let q=0;q<4;q++){
      const X=bx+(q&1),Y=by+(q>>1),gx=X-p.x0,gy=Y-yy;
      if(gx<0||gy<0||gx>=g.w||gy>=g.h)continue;
      const ga=g.a[gy*g.w+gx];if(!ga)continue;
      const k=Y*W+X,ef=(ga/255)*op*(1-a[(Y-r0)*W+X]/255);if(ef<=0)continue;
      const mf=1-BEHIND.shade*shade(X-dx,Y-dy)/255;
      f[k]=f[k]*(1-ef)+(lowY+(wY-lowY)*mf)*ef+0.5;es+=ef;ms+=mf*ef;
     }
     if(es>0){const ec=es/4,mc=ms/es,c=(by>>1)*cw+(bx>>1);f[N+c]=f[N+c]*(1-ec)+(128+wU*mc)*ec+0.5;f[N+Q+c]=f[N+Q+c]*(1-ec)+(128+wV*mc)*ec+0.5}
    }
   }
  }
  if(!enc.stdin.write(f))await new Promise((ok)=>enc.stdin.once('drain',ok));
  i++;
 }
 enc.stdin.end();
 try{await closed}finally{for(const p of plan){if(p.fd)fs.closeSync(p.fd);fs.rmSync(p.path,{force:true})}}
 return done;
}
`
