import { editorError, editorUser } from '@/lib/editor-auth'
import { editorMaterial, editorProjects } from '@/lib/variants'
const headers = { 'Cache-Control': 'private, no-store' }
/** Without ?project: the projects to choose from. With it: the approved material of that project. */
export async function GET(request: Request) {
  try {
    const user = editorUser(request)
    const project = new URL(request.url).searchParams.get('project')
    return Response.json(project ? await editorMaterial(user, project) : { projects: await editorProjects(user) }, { headers })
  } catch (error) { return editorError(error) }
}
