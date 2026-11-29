import {requireUser,AuthenticationError} from '@/lib/auth'
import {beginConnection} from '@/lib/buzzy/oauth'
import {apiError} from '@/lib/http'
import de from '@/lib/i18n/de.json'
import en from '@/lib/i18n/en.json'
import es from '@/lib/i18n/es.json'
export async function GET(request:Request){try{await requireUser();const locale=new URL(request.url).searchParams.get('lang')??'de',t=(locale==='es'?es:locale==='en'?en:de).buzzy;return new Response(`<!doctype html><html lang="${locale==='es'?'es':locale==='en'?'en':'de'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.title}</title><body><h1>${t.title}</h1><p>${t.description}</p><form method="post"><button>${t.connect}</button></form></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self' https://www.buzzy.now https://api.buzzy.now; frame-ancestors 'none'"}})}catch(e){if(e instanceof AuthenticationError){const lang=new URL(request.url).searchParams.get('lang');return Response.redirect(new URL(`/${lang==='en'||lang==='es'?lang:'de'}/login`,request.url),303)}return apiError(e)}}
export async function POST(request:Request){try{const origin=new URL(request.url).origin;if(request.headers.get('origin')!==origin)return Response.json({error:'invalid_origin'},{status:403});const {userId}=await requireUser(),url=await beginConnection(userId,origin);return request.headers.get('accept')?.includes('text/html')?Response.redirect(url,303):Response.json({url})}catch(e){return apiError(e)}}
