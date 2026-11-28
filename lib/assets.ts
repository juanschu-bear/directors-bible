import 'server-only'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { signedMediaUrl } from './media'
export async function listAssets(projectId?: string) {
  const { supabase } = await requireUser()
  const { data, error } = await supabase.from('assets').select('*, asset_views(*)').eq('project_id', await getProjectId(projectId)).order('name')
  if (error) throw error
  return Promise.all(data.map(async ({ asset_views, ...asset }) => ({ ...asset,
    views: await Promise.all(asset_views.map(async (view) => ({ ...view, signedUrl: await signedMediaUrl(view.image) }))),
  })))
}
