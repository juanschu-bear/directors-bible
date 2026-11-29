import {plannerPdf,shotTableXlsx} from '@/lib/export-formats'
import {projectPackage} from '@/lib/project-package'
import {blockPackage} from '@/lib/block-package'
import {filmPlan} from '@/lib/film-plan'
export const maxDuration=300
import { requireUser } from '@/lib/auth'
import { getProjectId } from '@/lib/projects'
import { apiError } from '@/lib/http'
import { parseShotNumbers, plannerExcerpt, shotTableCsv } from '@/lib/exports'
export async function GET(request: Request) {
  try {
    const { supabase } = await requireUser()
    const params = new URL(request.url).searchParams
    const format = params.get('format') ?? 'txt'
    if(format==='handover'){const block=params.get('block');const {stream,name}=await blockPackage(block&&block!=='all'?block:undefined,params.get('projectId')??undefined);return new Response(stream,{headers:{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${name}.zip"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
    if(format==='filmplan')return new Response(await filmPlan(params.get('projectId')??undefined),{headers:{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="Gesamtplan_Buzzy.txt"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
    if (!['txt','csv','pdf','xlsx','zip'].includes(format)) return Response.json({ error: 'invalid_format' }, { status: 400 })
    if(format==='zip')return new Response(await projectPackage(params.get('projectId')??undefined),{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename=directors-bible.zip','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
    let query = supabase.from('shots').select('*').is('archived_at',null).eq('project_id', await getProjectId(params.get('projectId') ?? undefined)).order('no')
    const numbers = ['txt','pdf'].includes(format) ? parseShotNumbers(params.get('shots')) : null
    if (numbers) query = query.in('no', numbers)
    const { data, error } = await query
    if (error) throw error
    if (numbers && data.length !== numbers.length) return Response.json({ error: 'shots_not_found' }, { status: 404 })
    const bytes=format==='pdf'?await plannerPdf(data):format==='xlsx'?await shotTableXlsx(data):null
    const mime=format==='pdf'?'application/pdf':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':format==='csv'?'text/csv; charset=utf-8':'text/plain; charset=utf-8'
    return new Response(bytes?new Uint8Array(bytes).buffer:format === 'csv' ? shotTableCsv(data) : plannerExcerpt(data), {
      headers: { 'Content-Type': mime,
        'Content-Disposition': `attachment; filename="shot-planner.${format}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) { return apiError(error) }
}
