import 'server-only'
import {requireUser} from './auth'
import {getProjectId} from './projects'
import {signedMediaUrl} from './media'
import {blockPlan} from './video-plan'
export async function listBlocks(projectId?:string){
 const {supabase}=await requireUser(),id=await getProjectId(projectId)
 const {data:blocks,error}=await supabase.from('video_blocks').select('*,tries(*)').eq('project_id',id).is('archived_at',null).order('position');if(error)throw error
 const {data:shots,error:se}=await supabase.from('shots').select('*').eq('project_id',id).is('archived_at',null).order('no');if(se)throw se
 return Promise.all(blocks.map(async b=>({...b,plan:blockPlan(shots.filter(s=>s.no>=b.shot_from&&s.no<=b.shot_to),b.prompt_form as 'continuous'|'timestamped'),tries:await Promise.all(b.tries.map(async t=>({...t,signedUrl:await signedMediaUrl(t.file_path)})))})))
}
export async function listMediaExports(projectId?:string){const {supabase}=await requireUser();const {data,error}=await supabase.from('media_exports').select('*').eq('project_id',await getProjectId(projectId)).order('created_at',{ascending:false});if(error)throw error;return Promise.all(data.map(async row=>({...row,signedUrl:await signedMediaUrl(row.file_path),edlUrl:await signedMediaUrl(row.edl_path)})))}
