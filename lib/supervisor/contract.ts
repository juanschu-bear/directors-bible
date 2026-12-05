import {z} from 'zod'
export const verdictSchema=z.object({verdict:z.enum(['pass','fix']),checks:z.array(z.object({ruleId:z.string(),result:z.enum(['pass','fail','unclear']),note:z.string().max(2000)}).strict()),promptFix:z.string().max(4000)}).strict()
export type Verdict=z.infer<typeof verdictSchema>
export type CheckRule={id:string;severity:string;name:string;check_text:string;category:string}
/** Model verdict cannot waive a missing/unclear blocker; likeness never decides. */
export function normalizeVerdict(raw:unknown,rules:CheckRule[]):Verdict{
 const v=verdictSchema.parse(raw),allowed=new Set([...rules.map(r=>r.id),'composition','artifacts','cuts','speech','idle'])
 // The model sometimes answers with the rule's name instead of its id. Map it back, so a real assessment is not thrown away as unknown.
 for(const c of v.checks)if(!allowed.has(c.ruleId)){const key=c.ruleId.trim().toLowerCase(),hit=rules.find(r=>r.name.trim().toLowerCase()===key);if(hit)c.ruleId=hit.id}
 v.checks=v.checks.filter(c=>allowed.has(c.ruleId))
 if(new Set(v.checks.map(c=>c.ruleId)).size!==v.checks.length)throw new Error('duplicate_checks')
 for(const r of rules)if(!v.checks.some(c=>c.ruleId===r.id))v.checks.push({ruleId:r.id,result:'unclear',note:'No assessment returned.'})
 const failed=v.checks.some(c=>{
  const r=rules.find(r=>r.id===c.ruleId)
  if(r&&/likeness|resemblance|ähnlichkeit|parecido/i.test(r.name+' '+r.category))return false
  return r?r.severity==='blocker'&&c.result!=='pass':c.result!=='pass'
 })
 v.verdict=failed?'fix':'pass'
 if(failed&&!v.promptFix.trim())v.promptFix='Correct or make clearly visible the failed and unclear checks listed above.'
 return v
}
