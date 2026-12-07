// Runs inside isolated compute. Receives signed URLs for the clips and for the uploads, never account credentials.
// Loads each clip once, then takes single pictures out of it at the asked seconds and uploads each one.
// After every upload it prints 1 line, so the cutting table can show the picture the moment it exists.
export const orderFramesScript = String.raw`
const fs=require('node:fs');const {pipeline}=require('node:stream/promises');const {spawn}=require('node:child_process');
(async()=>{
 const p=JSON.parse(fs.readFileSync('input.json','utf8'));
 const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
 const say=(o)=>process.stdout.write('@@'+JSON.stringify(o)+'\n');
 const grab=(file,t,out)=>new Promise((ok,bad)=>{const c=spawn(ff,['-hide_banner','-loglevel','error','-ss',String(Math.max(0,t)),'-i',file,'-frames:v','1','-vf','scale='+(p.width||360)+':-2','-q:v','5','-y',out]);const k=setTimeout(()=>c.kill('SIGKILL'),60000);c.on('error',bad);c.on('close',(code)=>{clearTimeout(k);code===0&&fs.existsSync(out)?ok():bad(Error('frame_failed'))})});
 const put=async(url,file)=>{const r=await fetch(url,{method:'PUT',headers:{'Content-Type':'image/jpeg'},body:fs.readFileSync(file)});if(!r.ok)throw Error('upload_failed')};
 // The clips in the order their pictures are asked for: the first clip's pictures go out while the next clip still loads.
 const order=[...new Set(p.shots.map((s)=>s.source))];
 const loaded=new Map();
 const load=(i)=>{if(!loaded.has(i))loaded.set(i,(async()=>{const r=await fetch(p.sources[i]);if(!r.ok)throw Error('download_failed');await pipeline(r.body,fs.createWriteStream('source'+i));return 'source'+i})());return loaded.get(i)};
 let done=0;
 for(const src of order){
  load(src).catch(()=>{});
  const nextSrc=order[order.indexOf(src)+1];if(nextSrc!==undefined)load(nextSrc).catch(()=>{});
  let file=null;try{file=await load(src)}catch{}
  const mine=p.shots.map((s,i)=>({s,i})).filter((x)=>x.s.source===src);
  let next=0;
  const work=async()=>{while(next<mine.length){const {s,i}=mine[next++],out='f'+i+'.jpg';try{if(!file)throw Error('no_source');await grab(file,s.t,out);await put(s.url,out);say({k:'shot',i})}catch(e){say({k:'miss',i})}done++}};
  await Promise.all(Array.from({length:Math.min(4,mine.length)},work));
 }
 fs.writeFileSync('result.json',JSON.stringify({done}));
})().catch((e)=>{console.error('order_frames_failed',String(e&&e.message||e));process.exit(1)});
`
