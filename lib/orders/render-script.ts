import { behindCode } from './behind-script'
import { lookCode } from './look-script'

// Runs inside isolated compute. Receives signed URLs for the sources and the uploads, never account credentials.
// Cuts 1 version of an order: every clip gets its own colour correction and the film grade, the parts follow in order, each brought to the
// format with its own framing, moved in on the speaker where planned. Pictures lie over the speaker while the voice goes on: filling the frame,
// above the speaker, with the speaker small in a circle, or a graphic over the blurred speaker. Then the finish, the graphics and captions,
// every voice brought to 1 level and cleaned, music measured and set under it, a sound on every picture, loudness for social feeds.
// Where the director chose words behind the head, the person is cut out and the word laid between the room and the person, piece by piece.
// It leaves a few pictures of the finished film for the cutting table and measures the loudness it ended at. Last it checks its own film:
// length, sound and picture are measured, and sheets of its pictures are laid out for the director to look at.
export const orderRenderScript = String.raw`
const fs=require('node:fs');const {pipeline}=require('node:stream/promises');const {execFileSync,spawnSync,spawn}=require('node:child_process');
${lookCode}
${behindCode}
;(async()=>{
 const p=JSON.parse(fs.readFileSync('input.json','utf8'));
 const ff=process.env.FFMPEG_PATH||require('ffmpeg-static');
 const say=(o)=>process.stdout.write('@@'+JSON.stringify(o)+'\n');
 const run=(args,t=240000)=>execFileSync(ff,['-hide_banner','-loglevel','error',...args],{stdio:'pipe',timeout:t,maxBuffer:16*1024*1024});
 // The last pass reports how far it is, about every second of film, so the table can follow the captions and the sound going in.
 const runLive=(args,onT,t=480000)=>new Promise((ok,bad)=>{const c=spawn(ff,['-hide_banner','-loglevel','error','-nostats','-progress','pipe:1',...args]);let buf='',last=-1;const k=setTimeout(()=>c.kill('SIGKILL'),t);c.stdout.setEncoding('utf8');c.stdout.on('data',(d)=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i);buf=buf.slice(i+1);const m=/^out_time_(?:us|ms)=(\d+)/.exec(l);if(m){const s=Number(m[1])/1e6;if(s-last>=1){last=s;onT(s)}}}});c.stderr.resume();c.on('error',bad);c.on('close',(code)=>{clearTimeout(k);code===0?ok():bad(Error('ffmpeg_failed'))})});
 fs.mkdirSync('fonts',{recursive:true});
 for(const [name,data] of Object.entries(p.fonts))fs.writeFileSync('fonts/'+name,Buffer.from(data,'base64'));
 fs.writeFileSync('subs.ass',p.ass||'');
 fs.writeFileSync('gfx.ass',p.gfx||'');
 for(let i=0;i<p.sources.length;i++){const r=await fetch(p.sources[i]);if(!r.ok)throw Error('download_failed');await pipeline(r.body,fs.createWriteStream('source'+i));}
 say({k:'loaded'});
 const info=p.sources.map((_,i)=>{const e=spawnSync(ff,['-hide_banner','-i','source'+i],{encoding:'utf8'}).stderr||'';const d=/Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(e);return {audio:/Audio:/.test(e),w:d?Number(d[1]):1920,h:d?Number(d[2]):1080}});
 const W=p.width,H=p.height,tall=H>=W,even=(n)=>Math.max(2,Math.round(n/2)*2);
 // The loudness of a stretch of sound in LUFS, or null when it is silent or too short to measure.
 const loud=(input)=>{const m=spawnSync(ff,['-hide_banner','-nostats',...input,'-af','ebur128=framelog=quiet','-f','null','-'],{encoding:'utf8',maxBuffer:16*1024*1024});const I=/I:\s*(-?[\d.]+)\s*LUFS/.exec(m.stderr||'');const v=I?Number(I[1]):NaN;return Number.isFinite(v)&&v>-60?v:null};
 // Every voice is brought to 1 level before it is cleaned; the voice chain lifts it to about -17, the music bed sits 16 under that.
 const VOICE=-20,BED=-33;
 // The colour of every clip, measured on the stretch the film really uses.
 const luts=p.sources.map((_,i)=>{
  if(!p.look)return false;
  const used=p.parts.flatMap((x)=>[...(x.source===i?[[x.from,x.to]]:[]),...(x.cover&&x.cover.source===i?[[x.cover.from,x.cover.from+x.to-x.from]]:[])]);
  if(!used.length)return false;
  const a=Math.min(...used.map((u)=>u[0])),b=Math.max(...used.map((u)=>u[1]));
  try{fs.writeFileSync('lut'+i+'.cube',makeCube(analyse(ff,'source'+i,a,Math.max(2,b-a))));return true}catch(e){return false}
 });
 const grade=(i)=>luts[i]?'lut3d=file=lut'+i+'.cube:interp=tetrahedral,':'';
 const fitOf=(src)=>p.fits[src]||{fit:'cover',x:0.5};
 // Where a person stands (0 left to 1 right) gives the crop that puts them in the middle, as far as the picture reaches.
 const centre=(p,full,win)=>Math.max(0,Math.min(full-win,p*full-win/2));
 const where=(src,at)=>Math.max(0,Math.min(1,at===undefined?fitOf(src).x:at));
 // Cover fills the frame around the person the director chose; frame keeps the whole picture over a blurred copy of it (also for 1 sentence
 // that shows the whole room).
 const fill=(src,w,h,at,mode)=>{
  const f=fitOf(src),s=info[src],sw=s.w*Math.max(w/s.w,h/s.h),left=Math.round(centre(where(src,at),sw,w));
  const cover='scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+':'+left+':(ih-'+h+')/2';
  return (mode||f.fit)==='frame'?'split[a][b];[a]scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',boxblur=40:4,eq=brightness=-0.1[bg];[b]scale='+w+':'+h+':force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2':cover;
 };
 // at: where the speaker of this piece stands, when the cut follows who speaks; otherwise the clip's own framing.
 const look=(src,zoom,at,mode)=>{
  let vf=grade(src)+fill(src,W,H,at,mode);
  // Moving in on the speaker: closer, a little above the middle where faces are, and still around the person where the crop put them.
  if(zoom&&zoom>1&&(mode||fitOf(src).fit)!=='frame'){
   const s=info[src],sw=s.w*Math.max(W/s.w,H/s.h),p=where(src,at),r=(p*sw-centre(p,sw,W))/W,zw=even(W*zoom);
   vf+=',scale='+zw+':-2,crop='+W+':'+H+':'+Math.round(centre(r,zw,W))+':(ih-'+H+')*0.38';
  }
  return vf+',setsar=1,fps=30';
 };
 // Closer on the speaker, for a half of the frame or a circle: a region around the person, in the upper part of the picture where faces are.
 // A wide picture (a room, a group) needs a tighter region than a picture that is already close; k is the part of the height it takes.
 // Heads sit a little above the middle of a wide picture and in the upper third of a tall one, so the region is placed around there.
 const close=(src,w,h,k,at)=>{
  const s=info[src],f=fitOf(src),aspect=w/h,wide=s.w>s.h;
  let rh=s.h*(wide?k:Math.min(0.9,k*1.25)),rw=rh*aspect;if(rw>s.w){rw=s.w;rh=rw/aspect}
  rw=even(rw);rh=even(rh);
  const x=Math.max(0,Math.min(1,at===undefined?f.x:at));
  const left=Math.round(centre(x,s.w,rw)),top=Math.round(Math.max(0,Math.min(s.h-rh,s.h*(wide?0.38:0.3)-rh*0.42)));
  return grade(src)+'crop='+rw+':'+rh+':'+left+':'+top+',scale='+w+':'+h+',setsar=1';
 };
 // The circle and its gold ring are made once, as pictures with a transparent outside.
 const S=even(Math.min(W,H)*(tall?0.36:0.3)),R=S+12,cx=W-S-Math.round(W*0.06),cy=Math.round(H*(tall?0.07:0.08));
 if(p.parts.some((x)=>x.graphic||(x.cover&&x.cover.form==='circle'))){
  run(['-f','lavfi','-i','color=c=black:s='+S+'x'+S,'-vf',"format=gray,geq=lum='if(lte(hypot(X-"+(S/2)+",Y-"+(S/2)+"),"+(S/2-1)+"),255,0)'",'-frames:v','1','-y','mask.png']);
  run(['-f','lavfi','-i','color=c=black:s='+R+'x'+R,'-vf',"format=rgba,geq=r='246':g='196':b='69':a='if(lte(hypot(X-"+(R/2)+",Y-"+(R/2)+"),"+(R/2-1)+"),255,0)'",'-frames:v','1','-y','ring.png']);
 }
 const ringOn=(base,face,m,rg,out)=>'['+m+':v]format=gray,scale='+S+':'+S+'[mk];['+face+']format=rgba[fz];[fz][mk]alphamerge[cc];['+base+']['+rg+':v]overlay='+(cx-6)+':'+(cy-6)+'[rz];[rz][cc]overlay='+cx+':'+cy+',setsar=1,fps=30['+out+']';
 const behind=p.behind||[],starts=[];p.parts.reduce((t,x)=>(starts.push(t),t+x.to-x.from),0);
 p.parts.forEach((part,i)=>{
  const d=part.to-part.from,args=['-ss',String(part.from),'-t',String(d),'-i','source'+part.source];
  let n=1,a=info[part.source].audio?'0:a:0':null,fc;
  const form=part.cover?(part.cover.form||'full'):null;
  if(part.cover){args.push('-ss',String(part.cover.from),'-t',String(d),'-i','source'+part.cover.source);n++}
  const ringed=!!part.graphic&&part.graphic.circle!==false,shape=ringed||form==='circle';
  let m=-1,rg=-1;if(shape){args.push('-loop','1','-i','mask.png','-loop','1','-i','ring.png');m=n;rg=n+1;n+=2}
  if(!a){args.push('-f','lavfi','-t',String(d),'-i','anullsrc=r=48000:cl=stereo');a=n+':a:0';n++}
  const cs=part.cover?part.cover.source:0,cx2=part.cover?part.cover.x:undefined;
  if(part.graphic&&!ringed){
   // A graphic under the title: the speaker stays blurred and darker behind it, without the circle.
   fc='[0:v]'+grade(part.source)+fill(part.source,W,H,part.x)+',boxblur=22:3,eq=brightness=-0.24:saturation=0.75,setsar=1,fps=30[v]';
  }else if(part.graphic){
   // A graphic: the speaker stays, blurred and darker, small and sharp in the circle; the graphic itself is burned in later.
   fc='[0:v]split[s1][s2];[s1]'+grade(part.source)+fill(part.source,W,H,part.x)+',boxblur=22:3,eq=brightness=-0.24:saturation=0.75,setsar=1[gbg];[s2]'+close(part.source,S,S,0.34,part.x)+'[face];'+ringOn('gbg','face',m,rg,'v');
  }else if(form==='split'){
   // The picture above the speaker (side by side in a wide frame), a gold seam between them.
   if(tall){const h2=even(H/2);fc='[1:v]'+(cs===part.source?close(cs,W,h2,0.46,cx2):grade(cs)+fill(cs,W,h2,cx2))+',setsar=1[top];[0:v]'+close(part.source,W,H-h2,0.46,part.x)+'[bot];[top][bot]vstack,drawbox=x=0:y='+(h2-4)+':w='+W+':h=8:color=0xF6C445:t=fill,setsar=1,fps=30[v]'}
   else{const w2=even(W/2);fc='[1:v]'+(cs===part.source?close(cs,w2,H,0.46,cx2):grade(cs)+fill(cs,w2,H,cx2))+',setsar=1[top];[0:v]'+close(part.source,W-w2,H,0.46,part.x)+'[bot];[top][bot]hstack,drawbox=x='+(w2-4)+':y=0:w=8:h='+H+':color=0xF6C445:t=fill,setsar=1,fps=30[v]'}
  }else if(form==='circle'){
   fc='[1:v]'+grade(cs)+fill(cs,W,H,cx2)+',setsar=1[cbg];[0:v]'+close(part.source,S,S,0.34,part.x)+'[face];'+ringOn('cbg','face',m,rg,'v');
  }else if(part.cover){
   fc='[1:v]'+grade(cs)+fill(cs,W,H,cx2)+',setsar=1,fps=30[v]';
  }else fc='[0:v]'+look(part.source,part.zoom,part.x,part.fit)+'[v]';
  // The voice of every piece to the same level: a guest without a microphone as present as a host with one. Measured with a little of
  // the sound around it, so short pieces get a steady value. Where it has to be lifted a lot, the room noise that comes up with it is taken down.
  let lift='';
  if(p.speech&&info[part.source].audio){const pad=1.2,from=Math.max(0,part.from-pad);const I=loud(['-ss',String(from),'-t',String(d+2*pad),'-i','source'+part.source,'-map','0:a:0']);if(I!==null){const g=Math.max(-10,Math.min(20,VOICE-I));lift='volume='+g.toFixed(1)+'dB,'+(g>9?'afftdn=nr=10:nf=-50,':'')}}
  // Every piece fades its sound in and out over a few milliseconds, so no cut clicks.
  fc+=';['+a+']'+lift+'afade=t=in:d=0.012,afade=t=out:st='+Math.max(0,d-0.016).toFixed(3)+':d=0.015[a]';
  // A piece that gets a word behind the head is kept without loss first: it is encoded once more after the word is laid in.
  const later=behind.some((w)=>w.part===i);
  // The finish (glow, darker edges, grain) belongs to the picture, so it comes before the word blocks: their letters stay clean on top of it.
  if(p.look)fc+=';[v]'+finish(W,H)+'[vf]';
  args.push('-filter_complex',fc,'-map',p.look?'[vf]':'[v]','-map','[a]','-t',String(d),'-c:v','libx264','-preset','ultrafast',...(later?['-qp','0']:['-crf','16']),'-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2','-y',later?'part'+i+'.full.mp4':'part'+i+'.mp4');
  run(args);
  say({k:'part',i});
 });
 // The words behind the head, piece by piece. A word that cannot stand well (nobody in the frame, the head too high for a word above it)
 // is left out; if the cutting out fails, the piece goes on without its words and the film is still made.
 const words=[],stood=new Set();
 for(let i=0;i<p.parts.length;i++){
  const wins=behind.filter((w)=>w.part===i);if(!wins.length)continue;
  let res;
  // A group as an order from before the groups wrote it: 1 word, 1 line.
  const linesOf=(w)=>w.lines&&w.lines.length?w.lines:[{at:w.at,text:w.text,t:w.from+0.06,role:'hero'}];
  try{res=await behindPiece(ff,'part'+i+'.full.mp4','part'+i+'.mp4',wins.map((w)=>({from:w.from-starts[i],to:w.to-starts[i],tone:w.tone||0,lines:linesOf(w).map((l)=>({text:String(l.text).toLowerCase(),t:l.t-starts[i],role:l.role||'lead'}))})),W,H)}
  catch(e){console.error('behind_failed',String(e&&e.message||e));res=wins.map(()=>({shown:false,why:'error'}));run(['-i','part'+i+'.full.mp4','-map','0','-c:v','libx264','-preset','ultrafast','-crf','16','-pix_fmt','yuv420p',...behindTags(ff,'part'+i+'.full.mp4').args,'-c:a','copy','-y','part'+i+'.mp4'])}
  // Every line is told on its own, as it really came out: the plan shows each sentence its block, and a line the room above the head had
  // no space for is told as left out. All lines of a group share its picture, taken when the last one stands. A line that stands takes
  // its words out of the running word; a line that doesn't keeps them there.
  wins.forEach((w,j)=>{const ls=linesOf(w),r=res[j],shot=Math.min(w.to-0.15,ls[ls.length-1].t+0.5),g=behind.indexOf(w);ls.forEach((l,n)=>{const ok=!!r.shown&&(!r.kept||r.kept.includes(n));if(ok)stood.add('b'+g+'.'+n);words.push({at:l.at,text:l.text,role:l.role||'hero',from:w.from,to:w.to,shot,shown:ok,...(ok?{}:{why:r.shown?'layout':r.why})})})});
  say({k:'behind',n:wins.reduce((n,w,j)=>n+(res[j].shown?(res[j].kept||linesOf(w)).length:0),0)});
 }
 if(p.ass&&stood.size)fs.writeFileSync('subs.ass',p.ass.split('\n').filter((l)=>!(l.startsWith('Dialogue:')&&stood.has(l.split(',')[4]))).join('\n'));
 fs.writeFileSync('list.txt',p.parts.map((_,i)=>"file 'part"+i+".mp4'").join('\n'));
 run(['-f','concat','-safe','0','-i','list.txt','-c','copy','-y','joined.mp4']);
 say({k:'joined'});
 const D=p.parts.reduce((n,x)=>n+(x.to-x.from),0);
 // The sounds of the film: a whoosh into every picture, a low hit under every graphic. Made here from noise and tones, nothing downloaded.
 const sfx=(p.sfx||[]).filter((e)=>e.t>=0&&e.t<D-0.1);
 if(sfx.length){
  run(['-f','lavfi','-i','anoisesrc=d=0.6:c=pink:a=0.6:r=48000','-af','highpass=f=350,lowpass=f=6500,afade=t=in:d=0.34:curve=exp,afade=t=out:st=0.34:d=0.26,volume=0.55,aformat=channel_layouts=stereo','-y','whoosh.wav']);
  run(['-f','lavfi','-i','sine=f=52:d=0.75:r=48000','-f','lavfi','-i','anoisesrc=d=0.07:c=brown:a=0.9:r=48000','-filter_complex','[0:a]afade=t=out:st=0.02:d=0.72:curve=exp,volume=1.5[s];[1:a]lowpass=f=900,afade=t=out:d=0.07[c];[s][c]amix=inputs=2:normalize=0,aformat=channel_layouts=stereo[a]','-map','[a]','-y','hit.wav']);
  const w=sfx.filter((e)=>e.kind==='whoosh'),h=sfx.filter((e)=>e.kind==='hit'),ins=[],legs=[];let k=0;
  const lay=(file,list)=>{if(!list.length)return;const idx=ins.length/2;ins.push('-i',file);const labels=list.map((_,j)=>'[x'+idx+'_'+j+']');legs.push('['+idx+':a]asplit='+list.length+labels.join('')+';'+list.map((e,j)=>{const ms=Math.max(0,Math.round(e.t*1000));return labels[j]+'adelay='+ms+'|'+ms+'[d'+(k++)+']'}).join(';'))};
  lay('whoosh.wav',w);lay('hit.wav',h);
  const all=Array.from({length:k},(_,j)=>'[d'+j+']').join('');
  run([...ins,'-filter_complex',legs.join(';')+';'+all+'amix=inputs='+k+':normalize=0:duration=longest,apad=whole_dur='+D.toFixed(3)+'[a]','-map','[a]','-t',D.toFixed(3),'-ar','48000','-ac','2','-y','sfx.wav']);
 }
 const args=['-i','joined.mp4'];let n=1,music=-1,fx=-1;
 if(p.music){
  const r=await fetch(p.music.url);if(!r.ok)throw Error('music_download_failed');await pipeline(r.body,fs.createWriteStream('music'));
  args.push('-stream_loop','-1','-ss',String(p.music.start||0),'-i','music');music=n++;
 }
 if(sfx.length){args.push('-i','sfx.wav');fx=n++}
 // The voice is cleaned: rumble out, sharp s softened, presence lifted, levels held together.
 let audio=p.speech?'[0:a]highpass=f=80,deesser=i=0.35,equalizer=f=3200:t=q:w=1.4:g=2.5,acompressor=threshold=0.09:ratio=3:attack=8:release=180:makeup=1.6[vo]':'[0:a]anull[vo]';
 let bed='vo';
 if(music>=0){
  // The music is measured and set under the voice, or as the main sound when nobody speaks; the given gain only when it can't be measured.
  const mI=loud(['-t','120','-i','music']),mdb=mI===null?20*Math.log10(p.music.gain||0.3):(p.speech?BED:-16)-mI;
  // Where a note asked for the music louder, quieter or gone: its level moves there within a quarter second and back again.
  const turns=(p.music.windows||[]).filter((w)=>w.to>w.from).map((w)=>'+('+(w.gain-1).toFixed(2)+')*clip(min((t-'+(w.from-0.25).toFixed(2)+')/0.25,('+(w.to+0.25).toFixed(2)+'-t)/0.25),0,1)').join('');
  const fade=(turns?"volume='max(0,1"+turns+")':eval=frame,":'')+'afade=t=in:d=0.6,afade=t=out:st='+Math.max(0,D-1.6).toFixed(2)+':d=1.5';
  audio+=p.speech
   ?';['+music+':a]volume='+mdb.toFixed(1)+'dB,'+fade+'[m];[vo]asplit=2[v1][v2];[m][v1]sidechaincompress=threshold=0.02:ratio=9:attack=15:release=450:makeup=1[md];[v2][md]amix=inputs=2:duration=first:normalize=0[mx]'
   :';['+music+':a]volume='+mdb.toFixed(1)+'dB,'+fade+'[m];[vo][m]amix=inputs=2:duration=first:normalize=0[mx]';
  bed='mx';
 }
 if(fx>=0){audio+=';['+fx+':a]volume=0.8[fx];['+bed+'][fx]amix=inputs=2:duration=first:normalize=0[fm]';bed='fm'}
 audio+=';['+bed+']loudnorm=I=-14:TP=-1.5:LRA=11[a]';
 // Graphics and captions are burned in last, so they stay clean; the finish is already in every piece.
 const vchain='[0:v]null'+(p.gfx?',subtitles=gfx.ass:fontsdir=fonts':'')+(p.ass?',subtitles=subs.ass:fontsdir=fonts':'')+'[v]';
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
 // Every word that stands, as it looks in the finished film: the picture the plan shows for its sentence.
 const sent=new Set();
 for(const w of words){
  const u=(p.wordUploads||[]).find((x)=>x.at===w.at);if(!w.shown||!u||sent.has(w.at))continue;
  sent.add(w.at);
  run(['-ss',Math.max(0,Math.min(D-0.05,w.shot)).toFixed(2),'-i','clip.mp4','-frames:v','1','-vf','scale=720:-2','-q:v','3','-y','w'+w.at+'.jpg']);
  await put(u.url,'w'+w.at+'.jpg','image/jpeg');
 }
 // The director checks his own finished film before he hands it over. Measured here: its real length, whether it has sound and where it
 // falls silent, where the picture is black or stands still, and the light of the picture twice a second. A part that fails is left out.
 const check={planned:Math.round(D*100)/100};
 // What ffmpeg wrote while it read the film. With "whole" the pass must have run to its end: a pass that broke off or ran out of time measured nothing.
 const probe=(args,whole)=>{const r=spawnSync(ff,['-hide_banner','-nostats',...args],{encoding:'utf8',timeout:240000,maxBuffer:64*1024*1024});if(whole&&(r.error||r.status!==0))throw Error('pass_failed_'+(r.error?r.error.code||'error':r.status));return String(r.stderr||'')};
 const spans=(log,a,b,end)=>{const out=[],re=new RegExp('('+a+'|'+b+')\\s*:\\s*(-?[0-9.]+)','g');let m,open=null;while((m=re.exec(log))){if(m[1]===a)open=Number(m[2]);else if(open!==null){out.push({from:Math.max(0,open),to:Number(m[2])});open=null}}if(open!==null)out.push({from:Math.max(0,open),to:end});return out};
 try{
  const head=probe(['-i','clip.mp4']),dm=/Duration: (\d+):(\d+):([0-9.]+)/.exec(head);
  if(!dm)throw Error('film_unreadable');
  check.length=Math.round((Number(dm[1])*3600+Number(dm[2])*60+Number(dm[3]))*100)/100;
  check.audio=/Stream #[^\n]*Audio/.test(head);
  const end=check.length||D;
  const log=probe(['-i','clip.mp4','-vf','blackdetect=d=0.4:pix_th=0.10,freezedetect=n=-55dB:d=2',...(check.audio?['-af','silencedetect=noise=-45dB:d=1.2']:['-an']),'-f','null','-'],true);
  check.blacks=spans(log,'black_start','black_end',end);check.freezes=spans(log,'freeze_start','freeze_end',end);
  if(check.audio)check.silences=spans(log,'silence_start','silence_end',end);
 }catch(e){console.error('check_measure_failed',String(e&&e.message||e))}
 try{
  const shot=spawnSync(ff,['-hide_banner','-loglevel','error','-i','clip.mp4','-vf','fps=2,scale=64:64,format=rgb24','-f','rawvideo','-'],{timeout:240000,maxBuffer:256*1024*1024});
  if(shot.error||shot.status!==0)throw Error('pass_failed_'+(shot.error?shot.error.code||'error':shot.status));
  const raw=shot.stdout||Buffer.alloc(0);
  const N=64*64*3,light=[];
  for(let f=0;(f+1)*N<=raw.length;f++){let sum=0,white=0;for(let i=f*N;i<(f+1)*N;i+=3){const R=raw[i],G=raw[i+1],B=raw[i+2];sum+=0.2126*R+0.7152*G+0.0722*B;if(R>=250&&G>=250&&B>=250)white++}light.push([Math.round(sum/4096),Math.round(white/4096*1000)/10])}
  if(light.length)check.light=light;
 }catch(e){console.error('check_light_failed',String(e&&e.message||e))}
 // And he looks at it: pictures of the finished film at even steps, laid out on sheets, each with its second written on it.
 let sheets=null;
 const sheetUrls=p.sheetUploads||[];
 if(sheetUrls.length){try{
  const len=check.length||D,tall=p.height>p.width*1.2,wide=p.width>p.height*1.2,cols=wide?3:4,rows=wide?4:3,per=cols*rows;
  const tw=wide?480:tall?270:320,th=Math.round(tw*p.height/p.width/2)*2,step=Math.max(1,Math.ceil(len/(per*sheetUrls.length)));
  const font=Object.keys(p.fonts||{}).find((f)=>/\.(ttf|otf)$/.test(f));
  const label=font?",drawtext=fontfile=fonts/"+font+":text='%{eif\\:t\\:d}s':x=8:y=8:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6":'';
  const make=(withLabel)=>run(['-i','clip.mp4','-vf','fps=1/'+step+',scale='+tw+':'+th+(withLabel?label:'')+',tile='+cols+'x'+rows+':padding=4:color=black','-q:v','4','-y','sheet%d.jpg']);
  let labels=!!font;
  try{make(labels)}catch(e){if(!labels)throw e;labels=false;make(false)}
  const files=fs.readdirSync('.').filter((f)=>/^sheet\d+\.jpg$/.test(f)).sort((a,b)=>parseInt(a.slice(5))-parseInt(b.slice(5))).slice(0,sheetUrls.length);
  // Small files, sent whole and tried twice: a connection that went stale while the film was measured must not cost the look.
  const send=async(url,file)=>{const body=fs.readFileSync(file);for(let n=0;;n++){try{const r=await fetch(url,{method:'PUT',headers:{'Content-Type':'image/jpeg'},body});if(r.ok)return;throw Error('upload_failed_'+r.status)}catch(e){if(n>=1)throw e;await new Promise((ok)=>setTimeout(ok,800))}}};
  for(let i=0;i<files.length;i++)await send(sheetUrls[i],files[i]);
  sheets={n:files.length,step,per,labels,pictures:Math.min(files.length*per,Math.floor(len/step)+1)};
 }catch(e){console.error('check_sheets_failed',String(e&&e.message||e))}}
 fs.writeFileSync('result.json',JSON.stringify({bytes:fs.statSync('clip.mp4').size,duration:Math.round(D*100)/100,lufs:loud(['-i','clip.mp4']),words,check,sheets}));
})().catch((e)=>{console.error('order_render_failed',String(e&&e.message||e));process.exit(1)});
`
