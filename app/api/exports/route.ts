import { requireUser } from '@/lib/auth'
import { getProjectId } from '@/lib/projects'
import { apiError } from '@/lib/http'
import { parseShotNumbers, plannerExcerpt, shotTableCsv } from '@/lib/exports'
export async function GET(request: Request) {
  try {
    const { supabase } = await requireUser()
    const params = new URL(request.url).searchParams
    const format = params.get('format') ?? 'txt'
    if (!['txt','csv'].includes(format)) return Response.json({ error: 'invalid_format' }, { status: 400 })
    let query = supabase.from('shots').select('*').is('archived_at',null).eq('project_id', await getProjectId(params.get('projectId') ?? undefined)).order('no')
    const numbers = format === 'txt' ? parseShotNumbers(params.get('shots')) : null
    if (numbers) query = query.in('no', numbers)
    const { data, error } = await query
    if (error) throw error
    if (numbers && data.length !== numbers.length) return Response.json({ error: 'shots_not_found' }, { status: 404 })
    return new Response(format === 'csv' ? shotTableCsv(data) : plannerExcerpt(data), {
      headers: { 'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="shot-planner.${format}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) { return apiError(error) }
}
