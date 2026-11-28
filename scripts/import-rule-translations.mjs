import {createClient} from '@supabase/supabase-js'
const ref='hlhxsuvtfyctyjdcyvaw'
if(process.env.NEXT_PUBLIC_SUPABASE_URL!==`https://${ref}.supabase.co`)throw new Error('Wrong project')
console.log(`Project directors-bible (${ref}); run rule_translations_${new Date().toISOString()}_${crypto.randomUUID()}`)
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const names=[['Terrace','Terrasse','Terraza'],['Pier','Steg','Muelle'],['Table','Tisch','Mesa'],['Chairs','Stühle','Sillas'],['Lanterns','Laternen','Linternas'],['Place settings','Gedecke','Servicios de mesa'],['Architecture','Architektur','Arquitectura'],['Sea','Meer','Mar'],['People','Personen','Personas'],['Likeness','Ähnlichkeit','Semejanza'],['Count','Personenzahl','Número de personas'],['Format','Format','Formato']]
for(const [en,de,es] of names){
 const {error}=await db.from('bible_rules').update({name_i18n:{de,en,es},category_i18n:{de,en,es}}).eq('user_id',process.env.IMPORT_USER_ID).eq('seed_key',en.toLowerCase()).eq('name_i18n','{}');if(error)throw error
}
console.log('Seed names and categories translated in de/en/es; existing translations preserved')
