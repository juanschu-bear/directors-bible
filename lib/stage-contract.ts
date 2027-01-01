import {studioCue} from './studio-plan'
import { z } from 'zod'
import {ruleFields} from './rule-validation'
export const dependencies:Record<number,number[]>={1:[],2:[1],3:[2],4:[3],5:[3,4],6:[5],7:[3,4,5,6],8:[3,7]}
export const standardViews=['front','side','back','full body','face close-up'] as const
const shot=z.object({studio:studioCue.optional(),no:z.number().int().positive(),act:z.number().int().positive(),actName:z.string(),actSub:z.string(),desc:z.string().min(1),action:z.string(),size:z.string(),angle:z.string(),move:z.string(),dur:z.number().positive(),purpose:z.string(),prompt:z.string().min(1),attach:z.string(),vo:z.string().nullable(),references:z.array(z.object({viewId:z.uuid(),label:z.string()})).default([])})
export function stageOutput(stage:number){
 const text=z.object({text:z.string().min(1)})
 switch(stage){
 case 1:return text.extend({directions:z.array(z.object({title:z.string(),concept:z.string()})).length(5),recommendation:z.number().int().min(1).max(5)})
 case 4:case 5:return text.extend({assets:z.array(z.object({kind:z.enum(['location','character','prop']),name:z.string().min(1),description:z.string(),prompt:z.string().min(1),name_i18n:z.object({de:z.string(),en:z.string(),es:z.string()}).optional()})),rules:z.array(ruleFields)})
 case 6:return text.extend({sheets:z.array(z.object({assetId:z.uuid(),views:z.array(z.object({view:z.enum(standardViews),prompt:z.string().min(1)})).length(5).refine(v=>new Set(v.map(x=>x.view)).size===5)}))})
 case 8:return text.extend({shots:z.array(shot).min(1).max(500).refine(rows=>rows.every((s,i)=>s.no===i+1),'Shot numbers must be contiguous film order')})
 default:return text
 }
}
export function renderPrompt(text:string,placeholders:string[],values:Record<string,string>){
 let result=text
 for(const key of placeholders){const value=values[key];if(!value?.trim())throw new Error(`missing_placeholder:${key}`);result=result.split(`[${key}]`).join(value)}
 return result
}
export function extractPlaceholders(text:string){return [...new Set([...text.matchAll(/\[([^\[\]\n]+)\]/g)].map(m=>m[1]))]}
/**
 * The first whole JSON object in an answer. The model sometimes wraps its answer in a code fence or adds a sentence before or after it;
 * the object itself is what was asked for, so what stands around it is left aside instead of failing the step.
 */
export function firstJson(text:string){
 const from=text.indexOf('{');if(from<0)return text
 let depth=0,inString=false,escaped=false
 for(let i=from;i<text.length;i++){
  const c=text[i]
  if(inString){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')inString=false;continue}
  if(c==='"')inString=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0)return text.slice(from,i+1)
 }
 return text.slice(from)
}
export function parseStageOutput(stage:number,text:string){return stageOutput(stage).parse(JSON.parse(firstJson(text)))}
