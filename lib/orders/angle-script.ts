// Runs inside isolated compute, with signed links for what it reads and writes and never an account key.
//
// cut: takes the stretch of 1 sentence out of its clip, framed on the person who speaks it when the clip is wider than the video,
// at a size the angle service accepts (at least 720 on the short side, at most 1080), and uploads it.
// take: downloads the finished angle, keeps it in our storage with a picture of it, and works out how far its picture runs behind the
// voice of the source. The cut shows the picture that much earlier, so the lips meet the words again.

/**
 * How the angle's picture sits against the voice of the source. The generated picture runs about 130 ms behind its own sound (measured
 * frame by frame on the first generation: lips against loudness). Its sound is the source's, normally in time; where it starts later or
 * earlier, the loudness of both shows by how much (the shift where both rise and fall together), and that is added. Plain numbers, no model.
 */
export const syncCode = String.raw`
const LAG_USUAL=0.13;
const envOf=(ff,file)=>{
 const {spawnSync}=require('node:child_process');
 const a=spawnSync(ff,['-hide_banner','-loglevel','error','-i',file,'-map','0:a:0','-ac','1','-ar','16000','-f','f32le','-'],{maxBuffer:256*1024*1024});
 if(a.status!==0||!a.stdout.length)return null;
 const b=a.stdout,sr=16000,x=new Float32Array(b.buffer,b.byteOffset,Math.floor(b.length/4)),env=[];
 for(let t=0;t*sr<x.length;t+=0.01){const i0=Math.floor(t*sr),i1=Math.min(x.length,Math.floor((t+0.04)*sr));let s=0;for(let i=i0;i<i1;i++)s+=x[i]*x[i];env.push(Math.sqrt(s/Math.max(1,i1-i0)))}
 return env;
};
const soundShift=(a,b)=>{let best={d:0,r:-1};for(let l=-50;l<=50;l++){let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0;for(let i=0;i<b.length;i++){const k=i-l;if(k<0||k>=a.length)continue;const x=a[k],y=b[i];n++;sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y}
 if(n<100)continue;const cv=sxy-sx*sy/n,vx=sxx-sx*sx/n,vy=syy-sy*sy/n,r=vx>0&&vy>0?cv/Math.sqrt(vx*vy):0;if(r>best.r)best={d:l/100,r}}return best};
const lagOf=(ff,inFile,outFile)=>{
 const a=envOf(ff,inFile),b=envOf(ff,outFile);
 const s=a&&b?soundShift(a,b):{d:0,r:0};
 return s.r>=0.8?{lag:Math.round((LAG_USUAL+s.d)*1000)/1000,shift:s.d,sure:true}:{lag:LAG_USUAL,shift:0,sure:false};
};
`

export const angleScript = String.raw`
const fs=require('node:fs');const {pipeline}=require('node:stream/promises');const {execFileSync,spawnSync}=require('node:child_process');
` + syncCode + String.raw`
;(async()=>{
 const p=JSON.parse(fs.readFileSync('input.json','utf8'));
 const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
 const run=(args,t=300000)=>execFileSync(ff,['-hide_banner','-loglevel','error',...args],{stdio:'pipe',timeout:t,maxBuffer:16*1024*1024});
 const probe=(file)=>{const e=spawnSync(ff,['-hide_banner','-i',file],{encoding:'utf8'}).stderr||'';const d=/Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(e),t=/Duration:\s*(\d+):(\d+):([\d.]+)/.exec(e);
  return {w:d?Number(d[1]):0,h:d?Number(d[2]):0,duration:t?Number(t[1])*3600+Number(t[2])*60+Number(t[3]):0,audio:/Audio:/.test(e)}};
 const get=async(url,file)=>{const r=await fetch(url);if(!r.ok)throw Error('download_failed');await pipeline(r.body,fs.createWriteStream(file))};
 const put=async(url,file,type)=>{const r=await fetch(url,{method:'PUT',headers:{'Content-Type':type},body:fs.createReadStream(file),duplex:'half'});if(!r.ok)throw Error('upload_failed')};
 const even=(n)=>Math.max(2,Math.round(n/2)*2);
 if(p.mode==='cut'){
  // Only the seconds that are needed are read from the clip.
  let src=p.url,s=probe(src);
  if(!s.w||!s.h){await get(p.url,'src.mp4');src='src.mp4';s=probe(src)}
  if(!s.w||!s.h)throw Error('no_picture');
  let cw=s.w,ch=s.h,crop='';
  if(p.aspect&&s.w/s.h>p.aspect+0.05){cw=even(s.h*p.aspect);const x=Math.max(0,Math.min(s.w-cw,(p.x??0.5)*s.w-cw/2));crop='crop='+cw+':'+ch+':'+Math.round(x)+':0,'}
  const short=Math.min(cw,ch),k=Math.max(720,Math.min(1080,short))/short,w=even(cw*k),h=even(ch*k);
  run(['-ss',String(p.from),'-t',String(p.seconds),'-i',src,'-map','0:v:0','-map','0:a:0?','-vf',crop+'scale='+w+':'+h+',fps=30,setsar=1,format=yuv420p','-c:v','libx264','-preset','veryfast','-crf','17','-c:a','aac','-b:a','192k','-ar','48000','-ac','2','-movflags','+faststart','-t',String(p.seconds),'-y','in.mp4']);
  await put(p.upload,'in.mp4','video/mp4');
  const o=probe('in.mp4');
  // 1 picture of the moment: the director looks at it to choose camera positions that suit the place.
  if(p.thumbUpload){run(['-ss',String(Math.min(1.2,o.duration/2)),'-i','in.mp4','-frames:v','1','-vf','scale=720:-2','-q:v','4','-y','in.jpg']);await put(p.thumbUpload,'in.jpg','image/jpeg')}
  fs.writeFileSync('result.json',JSON.stringify({width:o.w,height:o.h,duration:o.duration}));
  return;
 }
 if(p.mode==='take'){
  await get(p.output,'out.mp4');await get(p.input,'in.mp4');
  const o=probe('out.mp4');if(!o.w||!o.h)throw Error('no_picture');
  run(['-ss',String(Math.min(1,o.duration/2)),'-i','out.mp4','-frames:v','1','-vf','scale=540:-2','-q:v','4','-y','out.jpg']);
  await put(p.upload,'out.mp4','video/mp4');await put(p.thumbUpload,'out.jpg','image/jpeg');
  // 4 pictures across the angle: the plan shows the new camera positions it got.
  const shots=(p.frameUploads||[]).slice(0,6);
  for(let i=0;i<shots.length;i++){const t=o.duration*(i+0.5)/shots.length;run(['-ss',t.toFixed(2),'-i','out.mp4','-frames:v','1','-vf','scale=360:-2','-q:v','4','-y','f'+i+'.jpg']);await put(shots[i],'f'+i+'.jpg','image/jpeg')}
  const sync=o.audio?lagOf(ff,'in.mp4','out.mp4'):{lag:LAG_USUAL,shift:0,sure:false};
  fs.writeFileSync('result.json',JSON.stringify({width:o.w,height:o.h,duration:o.duration,sync}));
  return;
 }
 throw Error('unknown_mode');
})().catch((e)=>{console.error(e&&e.message||e);process.exit(1)});
`
