import { z } from 'zod'
export const localizedText=z.object({de:z.string().min(1).max(500),en:z.string().min(1).max(500),es:z.string().min(1).max(500)}).strict()
export const ruleScope=z.object({all:z.boolean().optional(),locations:z.array(z.uuid()).optional(),characters:z.array(z.uuid()).optional(),shots:z.array(z.uuid()).optional()}).strict()
export const ruleFields=z.object({name:z.string().min(1).max(200),category:z.string().min(1).max(200),name_i18n:localizedText.optional(),category_i18n:localizedText.optional(),severity:z.enum(['blocker','warning']),prompt_text:z.string().min(1).max(20000),check_text:z.string().min(1).max(20000),applies_to:ruleScope})
export const editableRule=ruleFields.partial().extend({status:z.enum(['draft','approved','inactive']).optional()}).strict().refine(v=>Object.keys(v).length>0)
export function appliesTo(scope:z.infer<typeof ruleScope>,shotId:string,refs:{assetId:string;kind:string}[]):boolean{
 return scope.all===true || Boolean(scope.shots?.includes(shotId)) || refs.some(r=>r.kind==='location'?scope.locations?.includes(r.assetId):r.kind==='character'&&scope.characters?.includes(r.assetId))
}
