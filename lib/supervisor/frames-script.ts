// Runs inside isolated compute. Receives only a signed URL, never account credentials.
export const framesScript=String.raw`
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const {pipeline}=require('node:stream/promises');
(async()=>{
 const config=JSON.parse(fs.readFileSync('input.json','utf8'));
 const response=await fetch(config.url);
 if(!response.ok)throw Error('download_failed');
 await pipeline(response.body,fs.createWriteStream('input.media'));
 const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
 const call=(args)=>execFileSync(ff,['-hide_banner',...args],{encoding:'utf8',maxBuffer:16*1024*1024,timeout:180000});
 // Decode the complete clip and detect scene changes. Metadata duration can be absent in WebM.
 let log='';
 const scan=require('node:child_process').spawnSync(ff,['-hide_banner','-i','input.media','-vf',"select='gt(scene,0.3)',showinfo",'-an','-f','null','-'],{encoding:'utf8',maxBuffer:16*1024*1024,timeout:180000});
 if(scan.status!==0)throw Error('clip_decode_failed');
 log=scan.stderr;
 const durationMatch=log.match(/Duration: (\d+):(\d+):([\d.]+)/);
 const times=[...log.matchAll(/time=(\d+):(\d+):([\d.]+)/g)];
 const d=durationMatch||times.at(-1);
 if(!d)throw Error('duration_missing');
 const duration=Number(d[1])*3600+Number(d[2])*60+Number(d[3]);
 const detectedCuts=[...log.matchAll(/pts_time:([\d.]+)/g)].map(m=>Number(m[1]));
 // How much changes from frame to frame, averaged per full second, on a small copy of the picture, cut frames left out. A frozen second is close to 0; this is what finds idle seconds without a model call.
 const motionScan=require('node:child_process').spawnSync(ff,['-hide_banner','-i','input.media','-vf',"scale=320:-2,select='gte(scene,0)',metadata=print",'-an','-f','null','-'],{encoding:'utf8',maxBuffer:64*1024*1024,timeout:180000});
 if(motionScan.status!==0)throw Error('clip_decode_failed');
 const sum=[],count=[];
 for(const m of motionScan.stderr.matchAll(/pts_time:([\d.]+)[\s\S]*?lavfi\.scene_score=([\d.]+)/g)){const s=Math.floor(Number(m[1])),v=Number(m[2]);if(v>=0.3)continue;sum[s]=(sum[s]||0)+v;count[s]=(count[s]||0)+1;}
 const motion=Array.from({length:Math.floor(duration+0.05)},(_,s)=>count[s]?Math.round(sum[s]/count[s]*1e5)/1e5:0);
 const sampleTimes=[...new Set([0,duration/2,Math.max(0,duration-0.08),...config.plannedCuts.filter(t=>t<duration),...detectedCuts].map(t=>Math.round(t*1000)/1000))].sort((a,b)=>a-b);
 if(sampleTimes.length>80)throw Error('too_many_cuts');
 const frames=sampleTimes.map((t,i)=>{call(['-ss',String(t),'-i','input.media','-frames:v','1','-vf','scale=960:960:force_original_aspect_ratio=decrease','-y','frame'+i+'.jpg']);return {time:t,base64:fs.readFileSync('frame'+i+'.jpg').toString('base64'),mime:'image/jpeg'};});
 fs.writeFileSync('result.json',JSON.stringify({duration,detectedCuts,motion,frames}));
})().catch(()=>{console.error('media_processing_failed');process.exit(1)});
`
