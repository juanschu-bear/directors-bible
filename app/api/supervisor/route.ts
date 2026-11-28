import {rerunCheck} from '@/lib/supervisor-actions'
import {readCheckResults} from '@/lib/supervisor'
import {apiError} from '@/lib/http'
export async function GET(request:Request){try{return Response.json(await readCheckResults(new URL(request.url).searchParams.get('tryId')??''),{headers:{'Cache-Control':'no-store'}})}catch(e){return apiError(e)}}
export async function POST(request:Request){try{if(request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'invalid_origin'},{status:403});return Response.json(await rerunCheck((await request.json()).tryId),{status:202})}catch(e){return apiError(e)}}
