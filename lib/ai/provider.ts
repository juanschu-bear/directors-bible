export type AIRequest={prompt:string;system:string;images?:{base64:string;mime:'image/png'|'image/jpeg'|'image/webp'}[];maxTokens?:number}
export type AIResult={text:string;model:string;usage:{input_tokens:number;output_tokens:number}}
export interface AIProvider{stream(request:AIRequest,onText:(text:string)=>void):Promise<AIResult>}
