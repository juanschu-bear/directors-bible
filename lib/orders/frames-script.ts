// Runs inside isolated compute. Receives signed URLs for the clips and for the uploads, never account credentials.
// Takes single pictures out of the clips at the asked seconds (ffmpeg seeks inside the file over the link, nothing is downloaded whole)
// and uploads each one. After every upload it prints 1 line, so the cutting table can show the picture the moment it exists.
export const orderFramesScript = String.raw`
const fs=require('node:fs');const {spawn}=require('node:child_process');
(async()=>{
 const p=JSON.parse(fs.readFileSync('input.json','utf8'));
 const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
 const grab=(url,t,out)=>new Promise((ok,bad)=>{const c=spawn(ff,['-hide_banner','-loglevel','error','-ss',String(Math.max(0,t)),'-i',url,'-frames:v','1','-vf','scale=360:-2','-q:v','5','-y',out]);const k=setTimeout(()=>c.kill('SIGKILL'),60000);c.on('error',bad);c.on('close',(code)=>{clearTimeout(k);code===0&&fs.existsSync(out)?ok():bad(Error('frame_failed'))})});
 const put=async(url,file)=>{const r=await fetch(url,{method:'PUT',headers:{'Content-Type':'image/jpeg'},body:fs.readFileSync(file)});if(!r.ok)throw Error('upload_failed')};
 let next=0,done=0;
 const work=async()=>{while(next<p.shots.length){const i=next++,s=p.shots[i],out='f'+i+'.jpg';try{await grab(p.sources[s.source],s.t,out);await put(s.url,out);process.stdout.write('@@'+JSON.stringify({k:'shot',i})+'\n')}catch(e){process.stdout.write('@@'+JSON.stringify({k:'miss',i})+'\n')}done++}};
 await Promise.all(Array.from({length:Math.min(4,p.shots.length)},work));
 fs.writeFileSync('result.json',JSON.stringify({done}));
})().catch((e)=>{console.error('order_frames_failed',String(e&&e.message||e));process.exit(1)});
`
