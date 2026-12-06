// Runs inside isolated compute. Receives signed URLs for the sources and the uploads, never account credentials.
// Cuts 1 version of an order: the parts in order, each brought to the format with its own framing, moved in on the speaker where planned,
// covered by a picture from other material where planned while the voice goes on, captions burned in, music under the voice, loudness for social feeds.
// Then it leaves a few pictures of the finished film for the cutting table and measures the loudness it ended at.
export const orderRenderScript=String.raw`
const fs=require('node:fs');const {pipeline}=require('node:stream/promises');const {execFileSync,spawnSync,spawn}=require('node:child_process');
(async()=>{
 const p=JSON.parse(fs.readFileSync('input.json','utf8'));
 const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
 const say=(o)=>process.stdout.write('@@'+JSON.stringify(o)+'\n');
 const run=(args,t=240000)=>execFileSync(ff,['-hide_banner','-loglevel','error',...args],{stdio:'pipe',timeout:t,maxBuffer:16*1024*1024});
 // The last pass reports how far it is, about every second of film, so the table can follow the captions and the sound going in.
 const runLive=(args,onT,t=480000)=>new Promise((ok,bad)=>{const c=spawn(ff,['-hide_banner','-loglevel','error','-nostats','-progress','pipe:1',...args]);let buf='',last=-1;const k=setTimeout(()=>c.kill('SIGKILL'),t);c.stdout.setEncoding('utf8');c.stdout.on('data',(d)=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i);buf=buf.slice(i+1);const m=/^out_time_(?:us|ms)=(\d+)/.exec(l);if(m){const s=Number(m[1])/1e6;if(s-last>=1){last=s;onT(s)}}}});c.stderr.resume();c.on('error',bad);c.on('close',(code)=>{clearTimeout(k);code===0?ok():bad(Error('ffmpeg_failed'))})});
 fs.mkdirSync('fonts',{recursive:true});
 for(const [name,data] of Object.entries(p.fonts))fs.writeFileSync('fonts/'+name,Buffer.from(data,'base64'));
 fs.writeFileSync('subs.ass',p.ass);
 for(let i=0;i<p.sources.length;i++){const r=await fetch(p.sources[i]);if(!r.ok)throw Error('download_failed');await pipeline(r.body,fs.createWriteStream('source'+i));}
 say({k:'loaded'});
 const audioOf=p.sources.map((_,i)=>/Audio:/.test(spawnSync(ff,['-hide_banner','-i','source'+i],{encoding:'utf8'}).stderr));
 const W=p.width,H=p.height;
 // Cover fills the frame and keeps the part of the picture the director chose; frame keeps the whole picture over a blurred copy of it.
 const look=(src,zoom)=>{
  const f=p.fits[src]||{fit:'cover',x:0.5};
  const x=Math.max(0,Math.min(1,f.x)).toFixed(3);
  const cover='scale='+W+':'+H+':force_original_aspect_ratio=increase,crop='+W+':'+H+':(iw-'+W+')*'+x+':(ih-'+H+')/2';
  let vf=f.fit==='frame'?'split[a][b];[a]scale='+W+':'+H+':force_original_aspect_ratio=increase,crop='+W+':'+H+',boxblur=40:4,eq=brightness=-0.1[bg];[b]scale='+W+':'+H+':force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2':cover;
  // Moving in on the speaker: a little closer, a little above the middle, where faces are.
  if(zoom&&zoom>1)vf+=',scale=trunc(iw*'+zoom+'/2)*2:-2,crop='+W+':'+H+':(iw-'+W+')/2:(ih-'+H+')*0.38';
  return vf+',setsar=1,fps=30';
 };
 p.parts.forEach((part,i)=>{
  const d=part.to-part.from,args=['-ss',String(part.from),'-t',String(d),'-i','source'+part.source];
  let v='0:v:0',a=audioOf[part.source]?'0:a:0':null,src=part.source;
  if(part.cover){args.push('-ss',String(part.cover.from),'-t',String(d),'-i','source'+part.cover.source);v='1:v:0';src=part.cover.source;}
  if(!a){args.push('-f','lavfi','-t',String(d),'-i','anullsrc=r=48000:cl=stereo');a=(part.cover?2:1)+':a:0';}
  args.push('-filter_complex','['+v+']'+look(src,part.cover?0:part.zoom)+'[v]','-map','[v]','-map',a,'-t',String(d),'-c:v','libx264','-preset','ultrafast','-crf','16','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2','-y','part'+i+'.mp4');
  run(args);
  say({k:'part',i});
 });
 fs.writeFileSync('list.txt',p.parts.map((_,i)=>"file 'part"+i+".mp4'").join('\n'));
 run(['-f','concat','-safe','0','-i','list.txt','-c','copy','-y','joined.mp4']);
 say({k:'joined'});
 const D=p.parts.reduce((n,x)=>n+(x.to-x.from),0);
 const args=['-i','joined.mp4'];let audio;
 if(p.music){
  const r=await fetch(p.music.url);if(!r.ok)throw Error('music_download_failed');await pipeline(r.body,fs.createWriteStream('music'));
  args.push('-stream_loop','-1','-ss',String(p.music.start||0),'-i','music');
  const fade='afade=t=in:d=0.6,afade=t=out:st='+Math.max(0,D-1.6).toFixed(2)+':d=1.5';
  audio=p.speech
   ?'[1:a]volume='+p.music.gain+','+fade+'[m];[0:a]asplit=2[v1][v2];[m][v1]sidechaincompress=threshold=0.02:ratio=9:attack=15:release=450:makeup=1[md];[v2][md]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[a]'
   :'[1:a]volume='+p.music.gain+','+fade+'[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[a]';
 }else audio='[0:a]loudnorm=I=-14:TP=-1.5:LRA=11[a]';
 const vchain=p.ass?'[0:v]subtitles=subs.ass:fontsdir=fonts[v]':'[0:v]null[v]';
 args.push('-filter_complex',vchain+';'+audio,'-map','[v]','-map','[a]','-t',D.toFixed(3),'-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart','-y','clip.mp4');
 say({k:'finish',caps:!!p.ass,music:!!p.music});
 await runLive(args,(sec)=>say({k:'burn',t:Math.round(sec*10)/10}));
 say({k:'mixed'});
 run(['-ss',String(Math.min(p.thumbAt||1,Math.max(0,D-0.1))),'-i','clip.mp4','-frames:v','1','-vf','scale=540:-2','-q:v','3','-y','thumb.jpg']);
 const put=async(url,file,type)=>{const r=await fetch(url,{method:'PUT',headers:{'Content-Type':type},body:fs.createReadStream(file),duplex:'half'});if(!r.ok)throw Error('upload_failed')};
 await put(p.upload,'clip.mp4','video/mp4');
 say({k:'uploaded'});
 if(p.thumbUpload)await put(p.thumbUpload,'thumb.jpg','image/jpeg');
 // A few pictures of the finished film, spread over its length, for the contact sheet on the cutting table.
 const frames=p.frameUploads||[];
 for(let i=0;i<frames.length;i++){
  const at=Math.min(D-0.05,(D*(i+0.5))/frames.length);
  run(['-ss',at.toFixed(2),'-i','clip.mp4','-frames:v','1','-vf','scale=360:-2','-q:v','4','-y','f'+i+'.jpg']);
  await put(frames[i],'f'+i+'.jpg','image/jpeg');
 }
 const m=spawnSync(ff,['-hide_banner','-nostats','-i','clip.mp4','-af','ebur128=framelog=quiet','-f','null','-'],{encoding:'utf8',maxBuffer:16*1024*1024});
 const I=/I:\s*(-?[\d.]+)\s*LUFS/.exec(m.stderr||'');
 fs.writeFileSync('result.json',JSON.stringify({bytes:fs.statSync('clip.mp4').size,duration:Math.round(D*100)/100,lufs:I?Number(I[1]):null}));
})().catch((e)=>{console.error('order_render_failed',String(e&&e.message||e));process.exit(1)});
`
