import 'server-only'
import {ZipArchive} from 'archiver'
import {PassThrough,Readable} from 'node:stream'
import {once} from 'node:events'
import {requireUser} from './auth'
import {getProjectId} from './projects'
import {shotTableCsv} from './exports'
/** Streams ZIP64-capable output; large approved clips are never buffered in RAM. */
export async function projectPackage(projectId?:string){
 const {supabase}=await requireUser(),id=await getProjectId(projectId)
 const [shots,rules,prompts,blocks,links,stages]=await Promise.all([
  supabase.from('shots').select('*').eq('project_id',id).is('archived_at',null).order('no'),
  supabase.from('bible_rules').select('*').eq('project_id',id),
  supabase.from('prompt_versions').select('*').order('slug').order('version'),
  supabase.from('video_blocks').select('*').eq('project_id',id).is('archived_at',null),
  supabase.from('project_assets').select('asset_id').eq('project_id',id),
  supabase.from('stage_runs').select('*').eq('project_id',id),
 ])
 for(const r of [shots,rules,prompts,blocks,links,stages])if(r.error)throw r.error
 const shotIds=new Set(shots.data!.map(s=>s.id)),blockIds=new Set(blocks.data!.map(b=>b.id)),assetIds=new Set(links.data!.map(a=>a.asset_id))
 const {data:approved,error}=await supabase.from('tries').select('*').eq('decision','approved');if(error)throw error
 const media=approved.filter(t=>t.shot_id&&shotIds.has(t.shot_id)||t.block_id&&blockIds.has(t.block_id)||t.asset_id&&assetIds.has(t.asset_id))
 const output=new PassThrough(),archive=new ZipArchive({zlib:{level:1},forceZip64:true}),abort=new AbortController()
 archive.on('error',()=>output.destroy(new Error('package_failed')));archive.on('warning',()=>output.destroy(new Error('package_missing_file')))
 output.on('close',()=>{abort.abort();archive.abort()});archive.pipe(output)
 const json=(name:string,data:unknown)=>archive.append(JSON.stringify(data,null,2),{name})
 json('shots.json',shots.data);archive.append(shotTableCsv(shots.data!),{name:'shots.csv'});json('rules.json',rules.data);json('prompts.json',prompts.data);json('stage-runs.json',stages.data);json('blocks.json',blocks.data);json('approved-media.json',media)
 // Start asynchronously after returning the stream. Each source is consumed before opening the next.
 const append=async()=>{
  try{
   for(const t of media){
    const signed=await supabase.storage.from('production-media').createSignedUrl(t.file_path,900);if(signed.error)throw signed.error
    const response=await fetch(signed.data.signedUrl,{signal:abort.signal});if(!response.ok||!response.body)throw new Error('media_missing')
    const entryName=`media/${t.kind}/${t.id}.${t.file_path.split('.').at(-1)?.replace(/[^a-z0-9]/gi,'')||'bin'}`
    const entryDone=new Promise<void>((resolve,reject)=>{
     const cleanup=()=>{archive.off('entry',onEntry);archive.off('error',onError);abort.signal.removeEventListener('abort',onAbort)}
     const onEntry=(entry:{name:string})=>{if(entry.name===entryName){cleanup();resolve()}}
     const onError=()=>{cleanup();reject(new Error('archive_failed'))}
     const onAbort=()=>{cleanup();reject(new Error('cancelled'))}
     archive.on('entry',onEntry);archive.once('error',onError);abort.signal.addEventListener('abort',onAbort,{once:true})
    })
    const source=Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);source.on('error',()=>output.destroy(new Error('media_read_failed')));archive.append(source,{name:entryName,store:true});await entryDone
   }
   await archive.finalize()
  }catch{output.destroy(new Error('package_failed'))}
 }
 void append()
 // Ensure errors have a listener before Web-stream conversion subscribes.
 output.on('error',()=>{});void once(output,'close').catch(()=>{})
 return Readable.toWeb(output) as ReadableStream<Uint8Array>
}
