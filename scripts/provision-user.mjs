import { createClient } from '@supabase/supabase-js'
import { existsSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
const email=process.env.JUAN_EMAIL
if(!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Set JUAN_EMAIL to the address Juan selected')
if(process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://hlhxsuvtfyctyjdcyvaw.supabase.co') throw new Error('Wrong Supabase project')
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const {data,error}=await db.auth.admin.listUsers()
if(error) throw error
let user=data.users.find(u=>u.email===email)
if(!user){
 if(data.users.length) throw new Error('Expected an empty single-user project. Review existing accounts first.')
 if(existsSync('.env.juan-login')) throw new Error('Credential file already exists. Review it before creating another account.')
 const password=randomBytes(32).toString('base64url')+'aA!'
 const result=await db.auth.admin.createUser({email,password,email_confirm:true})
 if(result.error)throw result.error
 user=result.data.user
 writeFileSync('.env.juan-login',`JUAN_EMAIL=${email}\nJUAN_PASSWORD=${password}\nIMPORT_USER_ID=${user.id}\n`,{mode:0o600,flag:'wx'})
 console.log('Credentials saved in ignored .env.juan-login (0600). Do not paste into PRs or logs.')
}
const imported=spawnSync(process.execPath,['scripts/import-seed.mjs'],{env:{...process.env,IMPORT_USER_ID:user.id},stdio:'inherit'})
process.exitCode=imported.status??1
