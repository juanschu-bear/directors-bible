// Word blocks behind the head, inside isolated compute. The person is cut out frame by frame with Robust Video Matting (the official ONNX model,
// run through onnxruntime-node as its documentation shows: src [1,3,H,W] in 0..1, 4 recurrent states that start as zeros [1,1,1,1] and
// are fed back every frame, downsample_ratio by the size of the picture). A block is a small poster of the words being said: lines of
// different size, stacked tight and overlapping, solid letters with a darker edge. It is laid into the picture between the room and the
// person: where the person stands it is hidden, and the person's soft shadow falls on it.
//
// Everything happens in the frame's own colours (YUV): only the pixels of the word change, every other pixel of the piece stays exactly
// as it was, and the piece is encoded again with the same settings and colour tags as every other piece, so they still join without a seam.

/** The model file and its checksum: the platform carries it, nothing is downloaded while a film is cut. */
export const MATTING_MODEL = { file: 'assets/models/rvm_mobilenetv3_fp32.onnx', sha256: '88d4531297118f595bf2fd60f6f566aec2e559393802d1f436c380f0cbbd2828' }
/** The runtime that runs the model, installed into the compute only when a film has words behind the head. */
export const MATTING_RUNTIME = 'onnxruntime-node@1.31.1'

export const behindCode = String.raw`
// The block: the main word as wide as the frame allows, its baseline a little below the top of the head so the head covers its foot. The
// other lines are set from it, in parts of its type height: the lines leading up to it above (the nearest first), the number at the right
// across them, the trailing line under it, half transparent. base and size are how the caption renderer sets these fonts (baseline below
// the top of a line, and size for a type height of 1). The whole block narrows a little to the right and leans, as if it stood in the room.
const BLOCK={overlap:0.2,margin:0.03,wide:0.87,em:0.235,least:0.11,narrow:0.62,squeeze:0.07,roll:2.5,edge:0.026,drop:0.42,fadeIn:0.16,fadeOut:0.22,rise:0.16,follow:0.7,shade:0.35,ghost:0.55,base:0.802,size:1.2017,cap:0.727,track:-0.035,
 leads:[{up:0.733,em:0.5},{up:1.26,em:0.43},{up:1.72,em:0.4}],num:{up:0.7,em:0.9},under:{down:0.52,em:0.4},
 white:{top:[255,255,255],bot:[238,238,244],side:[176,180,190]},
 tones:[{top:[255,238,40],bot:[255,196,0],side:[196,120,0]},{top:[255,110,228],bot:[236,36,196],side:[140,16,118]}],
 family:{lead:'DOS Block',ghost:'DOS Block',num:'DOS Number',hero:'DOS Hero'}};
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
// 1 line as a tight picture with its own transparency, set by the caption renderer in 1 of the block's fonts, the letters a little closer
// than the font sets them. em is the type height. ox and oy say where the picture lies from the left end and the top of its line.
const behindGlyph=(ff,text,family,em)=>{
 const S=Math.max(8,Math.round(em*BLOCK.size)),pad=Math.ceil(S*0.5),even=(n)=>n+(n&1),cw=even(Math.ceil(S*(text.length*0.75+1))+2*pad),ch=even(Math.ceil(S*1.5)+2*pad);
 fs.writeFileSync('behind-word.ass',['[Script Info]','ScriptType: v4.00+','PlayResX: '+cw,'PlayResY: '+ch,'WrapStyle: 2','','[V4+ Styles]',
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  'Style: W,'+family+','+S+',&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,'+(em*BLOCK.track).toFixed(2)+',0,1,0,0,7,0,0,0,1','','[Events]',
  'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text','Dialogue: 0,0:00:00.00,0:00:05.00,W,,0,0,0,,{\\pos('+pad+','+pad+')}'+text.replace(/[{}\\]/g,''),''].join('\n'));
 const raw=execFileSync(ff,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=black:s='+cw+'x'+ch,'-vf','subtitles=behind-word.ass:fontsdir=fonts','-frames:v','1','-f','rawvideo','-pix_fmt','gray','-'],{maxBuffer:cw*ch+4096});
 const lo=raw[0];let hi=lo,x0=cw,x1=-1,y0=ch,y1=-1;
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const v=raw[y*cw+x];if(v>hi)hi=v;if(v>lo+6){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}
 if(x1<0||hi-lo<40)return null;
 const w=x1-x0+1,h=y1-y0+1,a=new Uint8Array(w*h),k=255/(hi-lo);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=(raw[(y+y0)*cw+x+x0]-lo)*k;a[y*w+x]=v<=0?0:v>=255?255:v}
 return {w,h,a,ox:x0-pad,oy:y0-pad,S,em};
};
// A line no wider than it may be: set at the type height asked for, and smaller until it fits.
const behindSet=(ff,text,family,em,most,least)=>{
 for(let n=0;n<6;n++){const g=behindGlyph(ff,text,family,em);if(!g)return null;if(g.w<=most||em<=least)return g;em=Math.max(least,Math.floor(em*Math.min(0.97,most/g.w)))}
 return null;
};
// A soft blur of a picture's transparency (2 box passes each way), with room around it: the shadow a line throws on what lies behind it.
const behindBlur=(a,w0,h0,r)=>{
 const pad=2*r+1,w=w0+2*pad,h=h0+2*pad;let s=new Float32Array(w*h),t=new Float32Array(w*h);
 for(let y=0;y<h0;y++)for(let x=0;x<w0;x++)s[(y+pad)*w+x+pad]=a[y*w0+x];
 const pass=(src,dst,len,count,stride,step)=>{for(let c=0;c<count;c++){const base=c*stride;let sum=0;for(let i=-r;i<=r;i++)sum+=src[base+Math.max(0,Math.min(len-1,i))*step];for(let i=0;i<len;i++){dst[base+i*step]=sum/(2*r+1);sum+=src[base+Math.min(len-1,i+r+1)*step]-src[base+Math.max(0,i-r)*step]}}};
 for(let k=0;k<2;k++){pass(s,t,w,h,w,1);pass(t,s,h,w,1,w)}
 const o=new Uint8Array(w*h);for(let k=0;k<o.length;k++)o[k]=Math.min(255,s[k]);
 return {w,h,pad,a:o};
};
// The line as it stands in the block: the face runs from a light to the full colour, and a solid darker edge to the lower right gives it
// depth. A half transparent line has no edge. The colours are already those of the frame (tint).
const behindSolid=(g,look,op,tint)=>{
 const d=op<1?0:Math.max(2,Math.round(g.em*BLOCK.edge)),w=g.w+d,h=g.h+d,n=w*h,A=new Uint8Array(n),Y=new Float32Array(n),U=new Float32Array(n),V=new Float32Array(n),E=new Uint8Array(n);
 const top=tint(look.top),bot=tint(look.bot),side=tint(look.side);
 for(let i=1;i<=d;i++){const sx=Math.round(i*0.8);for(let y=0;y<g.h;y++)for(let x=0;x<g.w;x++){const v=g.a[y*g.w+x];if(v){const k=(y+i)*w+x+sx;if(v>E[k])E[k]=v}}}
 for(let y=0;y<h;y++){
  const t=g.h>1?Math.min(1,y/(g.h-1)):0,fy=top.Y+(bot.Y-top.Y)*t,fu=top.U+(bot.U-top.U)*t,fv=top.V+(bot.V-top.V)*t;
  for(let x=0;x<w;x++){
   const k=y*w+x,F=x<g.w&&y<g.h?g.a[y*g.w+x]/255:0,e=E[k]/255*(1-F),a=F+e;if(a<=0)continue;
   A[k]=Math.min(255,a*op*255+0.5);Y[k]=(fy*F+side.Y*e)/a;U[k]=(fu*F+side.U*e)/a;V[k]=(fv*F+side.V*e)/a;
  }
 }
 return {w,h,A,Y,U,V};
};
// The line where it stands in the frame: narrower to the right and leaning with the whole block (geo), with the shadow it throws.
const behindStand=(s,lx,ly,geo,r)=>{
 const fwd=(x,y)=>{const u=(x-geo.x0)/geo.bw,yy=geo.cy+(y-geo.cy)*(1-2*geo.sq*u),dx=x-geo.cx,dy=yy-geo.cy;return [geo.cx+dx*geo.cos-dy*geo.sin,geo.cy+dx*geo.sin+dy*geo.cos]};
 const c=[fwd(lx,ly),fwd(lx+s.w,ly),fwd(lx,ly+s.h),fwd(lx+s.w,ly+s.h)];
 const X0=Math.floor(Math.min(...c.map((q)=>q[0])))-1,Y0=Math.floor(Math.min(...c.map((q)=>q[1])))-1,w=Math.ceil(Math.max(...c.map((q)=>q[0])))+2-X0,h=Math.ceil(Math.max(...c.map((q)=>q[1])))+2-Y0;
 const n=w*h,A=new Uint8Array(n),Y=new Float32Array(n),U=new Float32Array(n),V=new Float32Array(n);
 for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){
  const dx=(X0+xx-geo.cx)*geo.cos+(Y0+yy-geo.cy)*geo.sin,dy=-(X0+xx-geo.cx)*geo.sin+(Y0+yy-geo.cy)*geo.cos,x=geo.cx+dx,u=(x-geo.x0)/geo.bw,y=geo.cy+dy/(1-2*geo.sq*u);
  const sx=x-lx,sy=y-ly;if(sx<=-1||sy<=-1||sx>=s.w||sy>=s.h)continue;
  const x0=Math.floor(sx),y0=Math.floor(sy),fx=sx-x0,fy=sy-y0;let a=0,best=-1,bw=0;
  for(let m=0;m<4;m++){const px=x0+(m&1),py=y0+(m>>1);if(px<0||py<0||px>=s.w||py>=s.h)continue;const wt=((m&1)?fx:1-fx)*((m>>1)?fy:1-fy),i=py*s.w+px,av=s.A[i];a+=av*wt;if(av*wt>bw){bw=av*wt;best=i}}
  if(best<0||a<1)continue;
  const k=yy*w+xx;A[k]=Math.min(255,a+0.5);Y[k]=s.Y[best];U[k]=s.U[best];V[k]=s.V[best];
 }
 return {x:X0,y:Y0,w,h,A,Y,U,V,sh:behindBlur(A,w,h,r)};
};
/**
 * The block of 1 group as it stands in the frame, for a head whose top is at the row given. lines: the lines in the order they are said,
 * each with its role. Gives back the lines as pictures in the order they are painted (the trailing line, the leading lines, the main word,
 * the number on top), or the reason the block cannot stand: no room above the head, or a line that cannot be set.
 */
const behindBlock=(ff,lines,W,H,top,tone,tint)=>{
 const hero=lines.find((l)=>l.role==='hero')||lines[lines.length-1],num=lines.find((l)=>l.role==='num'&&l!==hero),under=lines.find((l)=>l.role==='ghost'&&l!==hero);
 let leads=lines.filter((l)=>l!==hero&&l!==num&&l!==under&&l.role!=='ghost').reverse();
 const wide=W*BLOCK.wide,accent=BLOCK.tones[tone?1:0],other=BLOCK.tones[tone?0:1];
 let g0=behindSet(ff,hero.text,BLOCK.family.hero,Math.round(W*BLOCK.em),wide,W*0.05);if(!g0)return {why:'size'};
 let em=g0.em,shift=0;
 // A leading line too long to stand beside the number stands 1 row higher and runs behind the number's top.
 if(num&&leads.length){
  const a=behindGlyph(ff,leads[0].text,BLOCK.family.lead,em*BLOCK.leads[0].em),b=behindGlyph(ff,num.text,BLOCK.family.num,em*BLOCK.num.em);
  if(a&&b&&a.w>Math.max(g0.w,W*BLOCK.narrow)*0.9-b.w)shift=1;
 }
 leads=leads.slice(0,BLOCK.leads.length-shift);
 const slot=(k)=>BLOCK.leads[k+shift];
 // As much type as the room above the head carries; with too little room the farthest leading lines go first.
 for(;;){
  const up=Math.max(BLOCK.cap,num?BLOCK.num.up+BLOCK.num.em*BLOCK.cap:0,...leads.map((_,k)=>slot(k).up+slot(k).em*BLOCK.cap));
  const fits=(top-H*BLOCK.margin)/(up-BLOCK.overlap);
  if(fits>=W*BLOCK.least){em=Math.min(em,Math.floor(fits));break}
  if(!leads.length)return {why:'room'};
  leads=leads.slice(0,-1);
 }
 if(em<g0.em){g0=behindSet(ff,hero.text,BLOCK.family.hero,em,wide,W*0.05);if(!g0)return {why:'size'};em=g0.em}
 const bw=Math.max(g0.w,W*BLOCK.narrow),bx=Math.round((W-bw)/2),base=Math.round(top+BLOCK.overlap*em),items=[];
 // Where a line lies: the left end of its letters and its baseline; the row of its picture follows from how the renderer set it.
 const put=(l,g,x,by,look,op)=>{const s=behindSolid(g,look,op,tint);items.push({l,s,x:Math.round(x),y:Math.round(by-BLOCK.base*g.S+g.oy)})};
 let gn=null;
 if(num){gn=behindSet(ff,num.text,BLOCK.family.num,em*BLOCK.num.em,bw*0.7,em*0.4);if(!gn)return {why:'size'}}
 if(under){const g=behindSet(ff,under.text,BLOCK.family.ghost,em*BLOCK.under.em,bw*0.82,em*0.2);if(!g)return {why:'size'};put(under,g,bx+bw*0.14,base+BLOCK.under.down*em,BLOCK.white,BLOCK.ghost)}
 for(let k=leads.length-1;k>=0;k--){
  // The line next to the number keeps clear of it; the lines above may run behind its top.
  const most=k===0&&gn&&!shift?bw*0.9-gn.w:bw*0.9,g=behindSet(ff,leads[k].text,BLOCK.family.lead,em*slot(k).em,Math.max(bw*0.25,most),em*0.26);if(!g)return {why:'size'};
  put(leads[k],g,bx+bw*0.07,base-slot(k).up*em,BLOCK.white,1);
 }
 put(hero,g0,bx,base,accent,1);
 if(gn)put(num,gn,bx+bw-gn.w,base-BLOCK.num.up*em,other,1);
 const y0=Math.min(...items.map((q)=>q.y)),y1=Math.max(...items.map((q)=>q.y+q.s.h)),a=BLOCK.roll*Math.PI/180;
 const geo={cx:W/2,cy:(y0+y1)/2,x0:bx,bw,sq:BLOCK.squeeze,cos:Math.cos(a),sin:Math.sin(a)},r=Math.max(2,Math.round(em*0.06));
 return {em,sprites:items.map((q)=>({...behindStand(q.s,q.x,q.y,geo,r),l:q.l,rise:Math.round(q.s.h*BLOCK.rise)}))};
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
// The highest row where the person is in the middle of 1 frame, searched down to the row given: the top of the head.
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
 const dr=new ort.Tensor('float32',new Float32Array([behindRatio(W,H)]),[1]),a=new Uint8Array(N),fd=fs.openSync(path,'w'),tops=[];let i=0,n=0,top=H;
 for await(const f of behindFrames(ff,file,W,H)){
  if(i>=fb)break;
  if(i>=fw){
   for(let y=0;y<H;y++){const cy=(y>>1)*cw;for(let xx=0;xx<W;xx++){const k=y*W+xx,c=cy+(xx>>1),Y=(f[k]-oY)*kY,U=(f[N+c]-128)*kc,V=(f[N+Q+c]-128)*kc;
    const R=Y+rv*V,G=Y-gu*U-gv*V,B=Y+bu*U;x[k]=R<0?0:R>1?1:R;x[N+k]=G<0?0:G>1?1:G;x[2*N+k]=B<0?0:B>1?1:B}}
   const r=await behindSession.run({src,r1i:rec[0],r2i:rec[1],r3i:rec[2],r4i:rec[3],downsample_ratio:dr},['pha','r1o','r2o','r3o','r4o']);
   rec=[r.r1o,r.r2o,r.r3o,r.r4o];
   if(i>=fa){const p=r.pha.data;for(let k=0;k<N;k++){const v=p[k]*255+0.5;a[k]=v<=0?0:v>=255?255:v|0}fs.writeSync(fd,a);const h=behindTop(a,W,H);tops.push(h<H?h:tops.length?tops[tops.length-1]:H);if(h<top)top=h;n++}
  }
  i++;
 }
 fs.closeSync(fd);
 return {n,top:top<H?top:-1,tops};
}
// How far the words may sink with the head, frame by frame, so they stay behind it when the speaker leans down. Never further than the head
// itself in any frame around it (the head covers no more than the lowest third), smoothed so the words glide, and only up to the most given.
const behindFollow=(tops,top,most)=>{
 const n=tops.length,env=new Float32Array(n),out=new Int32Array(n);
 for(let j=0;j<n;j++){let m=1e9;for(let k=Math.max(0,j-10);k<=Math.min(n-1,j+10);k++)if(tops[k]<m)m=tops[k];env[j]=m}
 for(let j=0;j<n;j++){let sum=0,c=0;for(let k=Math.max(0,j-6);k<=Math.min(n-1,j+6);k++){sum+=env[k];c++}out[j]=Math.max(0,Math.min(most,Math.round(sum/c-top)))}
 return out;
};
/**
 * Lays the word blocks of 1 piece behind the person and writes the piece again. wins: the blocks of this piece, in seconds of the piece, in
 * order; each with its lines (text, role and the second it comes in) and which of the 2 colours its main word takes. Gives back for every
 * block whether it is shown and which of its lines stand (kept, by their place in the group), or why not: no person in the frame, or no
 * room above the head.
 */
async function behindPiece(ff,file,out,wins,W,H){
 const fps=30,N=W*H,Q=N/4,cw=W/2,tg=behindTags(ff,file),s=W/720,r=Math.max(2,Math.round(18*s)),dx=Math.round(14*s),dy=Math.round(10*s),lowY=tg.full?0:16;
 // A colour in the frame's own colours: the brightness as it is stored, the 2 colour parts around 0.
 const kr=tg.b709?0.2126:0.299,kb=tg.b709?0.0722:0.114;
 const tint=(rgb)=>{const [cr,cg,cb]=rgb.map((v)=>v/255),Yl=kr*cr+(1-kr-kb)*cg+kb*cb;return {Y:tg.full?Yl*255:16+219*Yl,U:(cb-Yl)/(2*(1-kb))*(tg.full?255:224),V:(cr-Yl)/(2*(1-kr))*(tg.full?255:224)}};
 const plan=[],done=[];
 for(const w of wins){
  const fa=Math.round(w.from*fps),fb=Math.round(w.to*fps),fw=Math.max(0,fa-15);
  if(fb-fa<6){done.push({shown:false,why:'short'});continue}
  const full='behind-full.raw',{n,top,tops}=await behindMatte(ff,file,W,H,fw,fa,fb,full);
  const skip=(why)=>{fs.rmSync(full,{force:true});done.push({shown:false,why})};
  if(top<0){skip('person');continue}
  const b=behindBlock(ff,w.lines,W,H,top,w.tone,tint);
  if(!b.sprites){skip(b.why);continue}
  const sprites=b.sprites.map((q)=>({...q,at:q.l===w.lines[0]?0:Math.max(0,q.l.t-w.from-0.06)}));
  // Only the rows the lines, their rise, their shadows and the way down with the head touch are kept, so the file of every block stays small.
  const most=Math.round(b.em*BLOCK.follow),drop=Math.round(b.em*0.045),pad=3*r+dy+2;
  const r0=Math.max(0,Math.min(...sprites.map((q)=>q.y-q.sh.pad))-pad),r1=Math.min(H,Math.max(...sprites.map((q)=>q.y+q.h+q.sh.pad+q.rise))+drop+most+pad+1),keep=Buffer.alloc((r1-r0)*W),path='behind-w'+plan.length+'.raw';
  const src=fs.openSync(full,'r'),dst=fs.openSync(path,'w');
  for(let j=0;j<n;j++){fs.readSync(src,keep,0,keep.length,j*N+r0*W);fs.writeSync(dst,keep)}
  fs.closeSync(src);fs.closeSync(dst);fs.rmSync(full,{force:true});
  plan.push({fa,fb:fa+n,path,r0,r1,sprites,drop,sink:behindFollow(tops,top,most)});
  // Which lines stand, by their place in the group: a leading line the room above the head had no space for is left out.
  done.push({shown:true,kept:b.sprites.map((q)=>w.lines.indexOf(q.l))});
 }
 const enc=spawn(ff,['-hide_banner','-loglevel','error','-f','rawvideo','-pix_fmt','yuv420p','-s',W+'x'+H,'-r',String(fps),'-i','-','-i',file,'-map','0:v','-map','1:a?','-c:v','libx264','-preset','ultrafast','-crf','16','-pix_fmt','yuv420p',...tg.args,'-c:a','copy','-y',out],{stdio:['pipe','ignore','pipe']});
 let err='';enc.stderr.on('data',(d)=>{err=(err+d).slice(-2000)});
 const closed=new Promise((ok,bad)=>{enc.on('error',bad);enc.on('close',(code)=>code===0?ok():bad(Error('behind_encode_failed '+err)))});
 let i=0;
 for await(const f of behindFrames(ff,file,W,H)){
  const p=plan.find((x)=>i>=x.fa&&i<x.fb);
  if(p){
   const j=i-p.fa,L=(p.fb-p.fa)/fps,t=j/fps,leave=behindEase((L-t)/BLOCK.fadeOut),r0=p.r0,r1=p.r1,a=Buffer.allocUnsafe((r1-r0)*W);
   if(!p.fd)p.fd=fs.openSync(p.path,'r');
   fs.readSync(p.fd,a,0,a.length,j*a.length);
   // What stands in this frame: every line from the moment it is said, coming up into its place; the block moves down with the head.
   const down=p.sink[j]||0,lay=[];
   for(const q of p.sprites){if(t<q.at)continue;const kin=behindEase((t-q.at)/BLOCK.fadeIn);lay.push({q,y:q.y+down+Math.round((1-kin)*q.rise),op:kin*leave})}
   if(lay.length){
    // The person's soft shadow, once for everything that stands in this frame.
    const ux0=Math.min(...lay.map((e)=>e.q.x)),uy0=Math.min(...lay.map((e)=>e.y)),ux1=Math.max(...lay.map((e)=>e.q.x+e.q.w)),uy1=Math.max(...lay.map((e)=>e.y+e.q.h));
    const shade=behindSoft(a,W,H,r0,r1,ux0-dx,uy0-dy,ux1-ux0,uy1-uy0,r);
    // Where the kept rows end the person counts as standing there: a line never shows through outside of them.
    const person=(X,Y)=>Y>=r0&&Y<r1?a[(Y-r0)*W+X]/255:1;
    for(const e of lay){
     if(e.op<=0)continue;
     const q=e.q,h=q.sh,hx=q.x-h.pad,hy=e.y-h.pad+p.drop;
     // The shadow the line throws on what is behind it, only in the brightness; then the line itself.
     for(let y=Math.max(0,hy);y<Math.min(H,hy+h.h);y++)for(let x=Math.max(0,hx);x<Math.min(W,hx+h.w);x++){
      const ha=h.a[(y-hy)*h.w+x-hx];if(!ha)continue;
      const k=y*W+x,d=(ha/255)*e.op*BLOCK.drop*(1-person(x,y));if(d>0)f[k]=f[k]-(f[k]-lowY)*d+0.5;
     }
     // Luma pixel by pixel; the chroma of every 2x2 block takes the average of its 4 pixels.
     const bx0=q.x&~1,by0=e.y&~1,bx1=Math.min(W,(q.x+q.w+1)&~1),by1=Math.min(H,(e.y+q.h+1)&~1);
     for(let by=Math.max(0,by0);by<by1;by+=2){
      for(let bx=Math.max(0,bx0);bx<bx1;bx+=2){
       let es=0,us=0,vs=0;
       for(let m=0;m<4;m++){
        const X=bx+(m&1),Y=by+(m>>1),gx=X-q.x,gy=Y-e.y;
        if(gx<0||gy<0||gx>=q.w||gy>=q.h)continue;
        const gi=gy*q.w+gx,ga=q.A[gi];if(!ga)continue;
        const k=Y*W+X,ef=(ga/255)*e.op*(1-person(X,Y));if(ef<=0)continue;
        const mf=1-BLOCK.shade*shade(X-dx,Y-dy)/255;
        f[k]=f[k]*(1-ef)+(lowY+(q.Y[gi]-lowY)*mf)*ef+0.5;es+=ef;us+=q.U[gi]*mf*ef;vs+=q.V[gi]*mf*ef;
       }
       if(es>0){const ec=es/4,c=(by>>1)*cw+(bx>>1);f[N+c]=f[N+c]*(1-ec)+(128+us/es)*ec+0.5;f[N+Q+c]=f[N+Q+c]*(1-ec)+(128+vs/es)*ec+0.5}
      }
     }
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
