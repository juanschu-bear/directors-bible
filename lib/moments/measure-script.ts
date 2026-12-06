// Runs inside isolated compute. Receives only a signed URL, never account credentials.
// Measures a piece of material without any model: how loud it is, where it is silent, where the picture cuts and moves, where the beat falls, plus a few frames to look at.
export const measureScript=String.raw`
const {spawnSync,execFileSync}=require('node:child_process');
const fs=require('node:fs');
const {pipeline}=require('node:stream/promises');
(async()=>{
 const config=JSON.parse(fs.readFileSync('input.json','utf8'));
 const response=await fetch(config.url);
 if(!response.ok)throw Error('download_failed');
 await pipeline(response.body,fs.createWriteStream('input.media'));
 const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
 const run=(args)=>{const r=spawnSync(ff,['-hide_banner','-nostats','-i','input.media',...args],{encoding:'utf8',maxBuffer:256*1024*1024,timeout:240000});if(r.status!==0)throw Error('decode_failed');return r.stderr};
 // Picture: per frame the change against the frame before (scene score, for cuts) and the mean luma difference (for movement), on a 320 px wide copy.
 const pic=run(['-map','0:v:0','-vf',"scale=320:-2,select='gte(scene,0)',metadata=print:key=lavfi.scene_score,signalstats,metadata=print:key=lavfi.signalstats.YDIF",'-an','-f','null','-']);
 const head=pic.match(/Duration: (\d+):(\d+):([\d.]+)/);
 const size=pic.match(/Video:.*?(\d{2,5})x(\d{2,5})/);
 const hasAudio=/Stream #\d+:\d+.*Audio:/.test(pic);
 const scenes=[...pic.matchAll(/pts_time:([\d.]+)\s*\n[^\n]*lavfi\.scene_score=([\d.]+)/g)].map(m=>[Number(m[1]),Number(m[2])]);
 const ydif=[...pic.matchAll(/pts_time:([\d.]+)\s*\n[^\n]*lavfi\.signalstats\.YDIF=([\d.]+)/g)].map(m=>[Number(m[1]),Number(m[2])]);
 // Without a duration in the header, the last frame's time stands in for it. Taken by a loop: a long clip has more frames than a spread may carry.
 let last=0;if(!head)for(const s of scenes)if(s[0]>last)last=s[0];
 const duration=head?Number(head[1])*3600+Number(head[2])*60+Number(head[3]):last;
 if(!(duration>0))throw Error('duration_missing');
 const cuts=scenes.filter(s=>s[1]>0.3&&s[0]>0.2).map(s=>Math.round(s[0]*100)/100);
 const seconds=Math.max(1,Math.ceil(duration-0.05));
 const sum=new Array(seconds).fill(0),count=new Array(seconds).fill(0);
 for(const [t,v] of ydif){if(cuts.some(c=>Math.abs(c-t)<0.06))continue;const s=Math.min(seconds-1,Math.floor(t));sum[s]+=v;count[s]++}
 const motion=sum.map((v,s)=>count[s]?Math.round(v/count[s]*1000)/1000:0);
 // Sound: momentary loudness every 100 ms and the silent stretches.
 let loud=[],silences=[],onsets=[],tempo=null;
 if(hasAudio){
  const snd=run(['-map','0:a:0','-vn','-af','ebur128=metadata=1,ametadata=print:key=lavfi.r128.M,silencedetect=noise=-35dB:d=0.35','-f','null','-']);
  const m=[...snd.matchAll(/pts_time:([\d.]+)\s*\n[^\n]*lavfi\.r128\.M=(-?[\d.]+|-inf)/g)].map(x=>[Number(x[1]),x[2]==='-inf'?-70:Math.max(-70,Number(x[2]))]);
  // 1 value per half second: the loudest moment in it.
  const halves=Math.ceil(duration*2);loud=new Array(halves).fill(-70);
  for(const [t,v] of m){const i=Math.min(halves-1,Math.floor(t*2));if(v>loud[i])loud[i]=v}
  loud=loud.map(v=>Math.round(v*10)/10);
  const starts=[...snd.matchAll(/silence_start: (-?[\d.]+)/g)].map(x=>Math.max(0,Number(x[1])));
  const ends=[...snd.matchAll(/silence_end: ([\d.]+)/g)].map(x=>Number(x[1]));
  silences=starts.map((s,i)=>({from:Math.round(s*100)/100,to:Math.round((ends[i]??duration)*100)/100})).filter(r=>r.to>r.from);
  // Beats: a sudden rise of loudness against the quiet just before it. Only called a tempo when the gaps between them are steady.
  for(let i=3;i<m.length;i++){const [t,v]=m[i];const floor=Math.min(m[i-1][1],m[i-2][1],m[i-3][1]);if(v>-40&&v-floor>=4&&(!onsets.length||t-onsets[onsets.length-1]>=0.25))onsets.push(Math.round(t*100)/100)}
  const gaps=onsets.slice(1).map((t,i)=>t-onsets[i]).filter(g=>g>=0.3&&g<=1.5).sort((a,b)=>a-b);
  if(gaps.length>=8){const mid=gaps[Math.floor(gaps.length/2)];const steady=gaps.filter(g=>Math.abs(g-mid)<=0.08).length/gaps.length;if(steady>=0.5)tempo=Math.round(60/mid)}
 }
 // Frames to look at: evenly spread, at most 16.
 const n=Math.min(16,Math.max(1,Math.round(duration/2)));
 const times=Array.from({length:n},(_,i)=>Math.min(Math.max(0,duration-0.1),Math.round(((i+0.5)*duration/n)*100)/100));
 const frames=times.map((t,i)=>{execFileSync(ff,['-hide_banner','-loglevel','error','-ss',String(t),'-i','input.media','-frames:v','1','-vf','scale=512:512:force_original_aspect_ratio=decrease','-q:v','4','-y','f'+i+'.jpg'],{timeout:60000});return {time:t,base64:fs.readFileSync('f'+i+'.jpg').toString('base64'),mime:'image/jpeg'}});
 fs.writeFileSync('result.json',JSON.stringify({duration:Math.round(duration*100)/100,width:size?Number(size[1]):0,height:size?Number(size[2]):0,hasAudio,cuts,motion,loudness:loud,silences,beats:tempo?onsets:[],tempo,frames}));
})().catch((e)=>{console.error('media_processing_failed',String(e&&e.message||e));process.exit(1)});
`
