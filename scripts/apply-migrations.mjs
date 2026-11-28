import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const ref='hlhxsuvtfyctyjdcyvaw'
if(readFileSync('supabase/.temp/project-ref','utf8').trim()!==ref)throw new Error('Wrong linked Supabase project')
console.log(`SQL project directors-bible (${ref}); run migrate_${new Date().toISOString()}_${crypto.randomUUID()}`)
const result=spawnSync('supabase',['db','push','--yes'],{env:process.env,stdio:'inherit'})
if(result.status!==0)process.exit(result.status??1)
