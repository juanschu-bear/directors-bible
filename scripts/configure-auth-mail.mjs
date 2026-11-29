import {execFileSync,spawnSync} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
const ref='hlhxsuvtfyctyjdcyvaw'
console.log(`Project directors-bible (${ref}); run auth_mail_${new Date().toISOString()}_${randomUUID()}`)
let token=process.env.SUPABASE_ACCESS_TOKEN
if(!token){token=execFileSync('security',['find-generic-password','-s','Supabase CLI','-w'],{encoding:'utf8'}).trim();if(token.startsWith('go-keyring-base64:'))token=Buffer.from(token.split(':')[1],'base64').toString()}
const endpoint=`https://api.supabase.com/v1/projects/${ref}/config/auth`
function api(method,body){const args=['-sS','--fail-with-body','--config','-',endpoint,'-X',method];let config=`header = "Authorization: Bearer ${token}"\n`;if(body){config+='header = "Content-Type: application/json"\n';config+='data = '+JSON.stringify(JSON.stringify(body))+'\n'}const r=spawnSync('curl',args,{input:config,encoding:'utf8'});if(r.status!==0)throw Error('auth_config_request_failed');return JSON.parse(r.stdout)}
const before=api('GET')
const patch={site_url:'https://directors-bible.vercel.app',uri_allow_list:'https://directors-bible.vercel.app/**,https://directors-bible-*-juanschu-bears-projects.vercel.app/**,http://localhost:3000/**,http://127.0.0.1:3000/**',mailer_subjects_recovery:'Director’s Bible — Passwort / Password / Contraseña',mailer_templates_recovery_content:await readFile('supabase/templates/recovery.html','utf8')}
const smtpFields=['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM']
if(smtpFields.every(k=>process.env[k]))Object.assign(patch,{smtp_host:process.env.SMTP_HOST,smtp_port:process.env.SMTP_PORT,smtp_user:process.env.SMTP_USER,smtp_pass:process.env.SMTP_PASSWORD,smtp_admin_email:process.env.SMTP_FROM,smtp_sender_name:'Director’s Bible'})
const after=api('PATCH',patch)
console.log('Recovery template and redirect URLs configured; custom SMTP:',Boolean(after.smtp_host??before.smtp_host))
