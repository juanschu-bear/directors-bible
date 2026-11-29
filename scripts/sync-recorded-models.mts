import {readFile} from 'node:fs/promises'
import {normalizeCatalog} from '../lib/buzzy/catalog-adapter'
import {adminClient} from '../lib/supabase/admin'
const raw=JSON.parse(await readFile('.env.buzzy-models.json','utf8')),models=normalizeCatalog(raw)
const {error}=await adminClient().from('model_catalog').upsert(models.map(m=>({id:m.id,user_id:process.env.IMPORT_USER_ID!,name:m.name,kind:m.kind,spec:m,raw,synced_at:new Date().toISOString()})),{onConflict:'id,user_id'})
if(error)throw error
console.log(`Imported ${models.length} image/video models. Prices absent: paid generation remains blocked.`)
