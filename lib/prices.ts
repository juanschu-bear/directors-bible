'use server'
import {z} from 'zod'
import {requireUser} from './auth'
import {modelSpec} from './buzzy/contracts'
export async function listPrices(){const {supabase}=await requireUser();const {data,error}=await supabase.from('model_prices').select('*').order('model');if(error)throw error;return data}
export async function setPrice(model:string,resolution:string,credits:number,per:'generation'|'second'){
 const p=z.object({model:z.string().min(1),resolution:z.string().min(1),credits:z.number().finite().min(0).max(1000000),per:z.enum(['generation','second'])}).parse({model,resolution,credits,per})
 const {supabase,userId}=await requireUser();const {data:m,error:me}=await supabase.from('model_catalog').select('spec').eq('id',p.model).single();if(me)throw me
 const spec=modelSpec.parse(m.spec);if(!(spec.kind==='voice'?p.resolution==='voice':spec.resolutions.includes(p.resolution))||(spec.kind!=='clip'&&p.per!=='generation'))throw Error('unsupported_price_parameters')
 const {data,error}=await supabase.from('model_prices').upsert({...p,user_id:userId,updated_at:new Date().toISOString()},{onConflict:'user_id,model,resolution'}).select().single();if(error)throw error;return data
}
