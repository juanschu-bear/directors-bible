export const finalCutScript=String.raw`
const fs=require('node:fs');const {pipeline}=require('node:stream/promises');const {execFileSync,spawnSync}=require('node:child_process');
(async()=>{const p=JSON.parse(fs.readFileSync('input.json'));const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
for(let i=0;i<p.sources.length;i++){const r=await fetch(p.sources[i]);if(!r.ok)throw Error('download_failed');await pipeline(r.body,fs.createWriteStream('source'+i));}
for(let i=0;i<p.segments.length;i++){const s=p.segments[i];const input='source'+s.source;const scan=spawnSync(ff,['-hide_banner','-i',input],{encoding:'utf8'}).stderr;
const hasAudio=/Audio:/.test(scan);const args=['-hide_banner','-ss',String(s.sourceIn),'-i',input];if(!hasAudio)args.push('-f','lavfi','-i','anullsrc=r=48000:cl=stereo');
args.push('-t',String(s.duration),'-map','0:v:0','-map',hasAudio?'0:a:0':'1:a:0','-vf','scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24','-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2','-y','seg'+i+'.mp4');execFileSync(ff,args,{stdio:'pipe',timeout:180000,maxBuffer:1024*1024});}
fs.writeFileSync('list.txt',p.segments.map((s,i)=>"file 'seg"+i+".mp4'\nduration "+s.duration).join('\n'));
execFileSync(ff,['-hide_banner','-f','concat','-safe','0','-i','list.txt','-c:v','copy','-c:a','aac','-t',String(p.segments.reduce((n,s)=>n+s.duration,0)),'-movflags','+faststart','-y','film.mp4'],{stdio:'pipe',timeout:180000});
if(p.voiceover){const v=await fetch(p.voiceover.url);if(!v.ok)throw Error('voice_download_failed');await pipeline(v.body,fs.createWriteStream('voice'));execFileSync(ff,['-i','film.mp4','-i','voice','-filter_complex','[1:a]adelay='+Math.round(p.voiceover.start*1000)+'|'+Math.round(p.voiceover.start*1000)+'[vo];[0:a][vo]amix=inputs=2:duration=first:normalize=0[a]','-map','0:v:0','-map','[a]','-c:v','copy','-c:a','aac','-movflags','+faststart','-y','mixed.mp4'],{stdio:'pipe',timeout:180000});fs.renameSync('mixed.mp4','film.mp4')}
const r=await fetch(p.upload,{method:'PUT',headers:{'Content-Type':'video/mp4'},body:fs.createReadStream('film.mp4'),duplex:'half'});if(!r.ok)throw Error('upload_failed');fs.writeFileSync('result.json',JSON.stringify({bytes:fs.statSync('film.mp4').size}));
})().catch(()=>{console.error('final_cut_failed');process.exit(1)});
`
