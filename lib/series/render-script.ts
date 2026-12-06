// Runs inside isolated compute. Receives signed URLs for the sources and the uploads, never account credentials.
// Cuts 1 clip of a series: the parts in order, brought to the format, the captions burned in, music laid under the voice and the loudness set for social feeds.
export const renderScript=String.raw`
const fs=require('node:fs');const {pipeline}=require('node:stream/promises');const {execFileSync,spawnSync}=require('node:child_process');
(async()=>{
 const p=JSON.parse(fs.readFileSync('input.json','utf8'));
 const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
 const run=(args,t=240000)=>execFileSync(ff,['-hide_banner','-loglevel','error',...args],{stdio:'pipe',timeout:t,maxBuffer:16*1024*1024});
 fs.mkdirSync('fonts',{recursive:true});
 for(const [name,data] of Object.entries(p.fonts))fs.writeFileSync('fonts/'+name,Buffer.from(data,'base64'));
 fs.writeFileSync('subs.ass',p.ass);
 for(let i=0;i<p.sources.length;i++){const r=await fetch(p.sources[i]);if(!r.ok)throw Error('download_failed');await pipeline(r.body,fs.createWriteStream('source'+i));}
 const W=p.width,H=p.height;
 // Cover fills the frame and cuts the edges; frame keeps the whole picture and fills the rest with a blurred copy of it.
 const cover='scale='+W+':'+H+':force_original_aspect_ratio=increase,crop='+W+':'+H;
 const vf=p.fit==='frame'?'split[a][b];[a]'+cover+',boxblur=40:4,eq=brightness=-0.1[bg];[b]scale='+W+':'+H+':force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=30':cover+',setsar=1,fps=30';
 p.parts.forEach((part,i)=>{
  const input='source'+part.source;
  const hasAudio=/Audio:/.test(spawnSync(ff,['-hide_banner','-i',input],{encoding:'utf8'}).stderr);
  const args=['-ss',String(part.from),'-t',String(part.to-part.from),'-i',input];
  if(!hasAudio)args.push('-f','lavfi','-t',String(part.to-part.from),'-i','anullsrc=r=48000:cl=stereo');
  args.push('-filter_complex','[0:v:0]'+vf+'[v]','-map','[v]','-map',hasAudio?'0:a:0':'1:a:0','-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2','-y','part'+i+'.mp4');
  run(args);
 });
 fs.writeFileSync('list.txt',p.parts.map((_,i)=>"file 'part"+i+".mp4'").join('\n'));
 run(['-f','concat','-safe','0','-i','list.txt','-c','copy','-y','joined.mp4']);
 const D=p.parts.reduce((n,x)=>n+(x.to-x.from),0);
 const args=['-i','joined.mp4'];let audio;
 if(p.music){
  const r=await fetch(p.music.url);if(!r.ok)throw Error('music_download_failed');await pipeline(r.body,fs.createWriteStream('music'));
  args.push('-stream_loop','-1','-ss',String(p.music.start||0),'-i','music');
  const fade='afade=t=in:d=0.6,afade=t=out:st='+Math.max(0,D-1.6).toFixed(2)+':d=1.5';
  // Under speech the music ducks: the voice drives a compressor on the music, so it gets quieter exactly while somebody speaks and comes back in the pauses.
  audio=p.speech
   ?'[1:a]volume='+p.music.gain+','+fade+'[m];[0:a]asplit=2[v1][v2];[m][v1]sidechaincompress=threshold=0.02:ratio=9:attack=15:release=450:makeup=1[md];[v2][md]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[a]'
   :'[1:a]volume='+p.music.gain+','+fade+'[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[a]';
 }else audio='[0:a]loudnorm=I=-14:TP=-1.5:LRA=11[a]';
 args.push('-filter_complex','[0:v]subtitles=subs.ass:fontsdir=fonts[v];'+audio,'-map','[v]','-map','[a]','-t',D.toFixed(3),'-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart','-y','clip.mp4');
 run(args,480000);
 run(['-ss',String(Math.min(p.thumbAt||1,Math.max(0,D-0.1))),'-i','clip.mp4','-frames:v','1','-vf','scale=540:-2','-q:v','3','-y','thumb.jpg']);
 const put=async(url,file,type)=>{const r=await fetch(url,{method:'PUT',headers:{'Content-Type':type},body:fs.createReadStream(file),duplex:'half'});if(!r.ok)throw Error('upload_failed')};
 await put(p.upload,'clip.mp4','video/mp4');
 if(p.thumbUpload)await put(p.thumbUpload,'thumb.jpg','image/jpeg');
 fs.writeFileSync('result.json',JSON.stringify({bytes:fs.statSync('clip.mp4').size,duration:Math.round(D*100)/100}));
})().catch((e)=>{console.error('series_render_failed',String(e&&e.message||e));process.exit(1)});
`
