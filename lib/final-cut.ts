import 'server-only'
import {dimensions} from './film-format'
import {adminClient} from './supabase/admin'
import {runMediaScript} from './media-compute'
import {finalCutScript} from './final-cut-script'
import {edlCsv,type EditSegment} from './video-plan'
export async function renderFinalCut(exportId:string){
 const db=adminClient(),{data:e,error}=await db.from('media_exports').select('*').eq('id',exportId).eq('kind','final_cut').single();if(error)throw error;if(e.status==='complete')return
 try{
 await db.from('media_exports').update({status:'running'}).eq('id',exportId)
 const {data:shots,error:se}=await db.from('shots').select('*').eq('project_id',e.project_id).eq('user_id',e.user_id).is('archived_at',null).order('no');if(se)throw se;if(!shots.length)throw new Error('no_shots')
 const {data:blocks,error:be}=await db.from('video_blocks').select('*').eq('project_id',e.project_id).eq('user_id',e.user_id).is('archived_at',null);if(be)throw be
 const {data:tries,error:te}=await db.from('tries').select('*').eq('user_id',e.user_id).eq('kind','clip').eq('decision','approved').order('created_at',{ascending:false});if(te)throw te
 const segments:EditSegment[]=[];let timeline=0
 for(const shot of shots){
  const single=tries.find(t=>t.shot_id===shot.id),block=blocks.find(b=>b.shot_from<=shot.no&&b.shot_to>=shot.no&&b.status==='approved'&&tries.some(t=>t.block_id===b.id)),t=single??tries.find(t=>t.block_id===block?.id)
  if(!t)throw new Error('missing_approved_clip')
  const sourceIn=single?0:shots.filter(s=>s.no>=block!.shot_from&&s.no<shot.no).reduce((a,s)=>a+s.dur,0)
  const details=t.check_details as {duration?:number}|null
  if(!details?.duration||details.duration+0.05<sourceIn+shot.dur)throw new Error('clip_duration_unverified')
  segments.push({shot:shot.no,tryId:t.id,path:t.file_path,sourceIn,duration:shot.dur,timelineIn:timeline});timeline+=shot.dur
 }
 const paths=[...new Set(segments.map(s=>s.path))],sources=[]
 for(const path of paths){const signed=await db.storage.from('production-media').createSignedUrl(path,1800);if(signed.error)throw signed.error;sources.push(signed.data.signedUrl)}
 let voiceover: {url:string;start:number}|undefined;const closing=shots.find(s=>s.no===31);if(closing?.vo){const {data:v,error:ve}=await db.from('tries').select('file_path').eq('shot_id',closing.id).eq('user_id',e.user_id).eq('kind','voice').eq('decision','approved').maybeSingle();if(ve)throw ve;if(!v)throw Error('missing_approved_voiceover');const signed=await db.storage.from('production-media').createSignedUrl(v.file_path,1800);if(signed.error)throw signed.error;voiceover={url:signed.data.signedUrl,start:segments.find(s=>s.shot===31)!.timelineIn}}
 const {data:narration,error:ne}=await db.from('narration_lines').select('*,tries(kind,decision,file_path)').eq('project_id',e.project_id).eq('user_id',e.user_id).order('position');if(ne)throw ne
 const narrationTracks=[]
 for(const n of narration){const take=n.tries.find(t=>t.kind==='narration'&&t.decision==='approved');if(!take)throw Error('missing_approved_narration');const first=segments.find(s=>s.shot===n.shot_from),last=segments.find(s=>s.shot===n.shot_to);if(!first||!last)throw Error('narration_range_missing');const signed=await db.storage.from('production-media').createSignedUrl(take.file_path,1800);if(signed.error)throw signed.error;narrationTracks.push({url:signed.data.signedUrl,start:first.timelineIn,end:last.timelineIn+last.duration})}
 const dialogue=segments.filter(s=>shots.some(shot=>shot.no===s.shot&&shot.vo)).map(s=>({start:s.timelineIn,end:s.timelineIn+s.duration}))
 const path=`${e.user_id}/exports/${e.id}.mp4`,edlPath=`${e.user_id}/exports/${e.id}.csv`,upload=await db.storage.from('production-media').createSignedUploadUrl(path,{upsert:true});if(upload.error)throw upload.error
 const {data:project,error:pe}=await db.from('projects').select('aspect_ratio').eq('id',e.project_id).eq('user_id',e.user_id).single()
 if(pe)throw pe
 await runMediaScript(finalCutScript,{...dimensions(project.aspect_ratio),sources,voiceover,narrationTracks,dialogue,segments:segments.map(s=>({...s,source:paths.indexOf(s.path)})),upload:upload.data.signedUrl})
 const edl=await db.storage.from('production-media').upload(edlPath,edlCsv(segments),{contentType:'text/csv',upsert:true});if(edl.error)throw edl.error
 const saved=await db.from('media_exports').update({status:'complete',file_path:path,edl_path:edlPath}).eq('id',exportId);if(saved.error)throw saved.error
 }catch(error){await db.from('media_exports').update({status:'failed',error:error instanceof Error&&['missing_approved_clip','clip_duration_unverified','no_shots','missing_approved_narration','narration_range_missing'].includes(error.message)?error.message:'render_failed'}).eq('id',exportId);throw new Error('render_failed')}
}
