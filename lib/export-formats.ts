import {PDFDocument,rgb} from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import ExcelJS from 'exceljs'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {plannerExcerpt,type ExportShot} from './exports'
export async function plannerPdf(shots:ExportShot[]){
 const doc=await PDFDocument.create();doc.registerFontkit(fontkit)
 const font=await doc.embedFont(await readFile(join(process.cwd(),'assets/fonts/NotoSans-Regular.ttf')),{subset:true})
 doc.setTitle('Director’s Bible — Shot Planner');doc.setCreator('Director’s Bible')
 let page=doc.addPage([595.28,841.89]),y=770
 const newPage=()=>{page=doc.addPage([595.28,841.89]);y=770}
 function line(text:string,size=10){if(y<60)newPage();page.drawText(text,{x:48,y,size,font,color:rgb(.12,.14,.16)});y-=size===16?26:15}
 function wrap(text:string){let current='';for(const word of text.split(/\s+/)){if(font.widthOfTextAtSize(current+(current?' ':'')+word,10)>499&&current){line(current);current=''}
  // Long unbroken prompts/URLs wrap by glyph, too.
  for(const char of (current?' ':'')+word){if(font.widthOfTextAtSize(current+char,10)>499){line(current);current=''}current+=char}
 }line(current)}
 line('Director’s Bible / Shot Planner',16);y-=8
 for(const shot of [...shots].sort((a,b)=>a.no-b.no)){
  if(y<180)newPage();line(`Shot ${shot.no}`,16)
  for(const paragraph of plannerExcerpt([shot]).split('\n').slice(1))wrap(paragraph)
  y-=16
 }
 for(const [i,p] of doc.getPages().entries())p.drawText(`${i+1} / ${doc.getPageCount()}`,{x:500,y:28,size:8,font,color:rgb(.45,.45,.45)})
 return doc.save()
}
export async function shotTableXlsx(shots:Record<string,unknown>[]){
 const workbook=new ExcelJS.Workbook();workbook.creator='Director’s Bible';const sheet=workbook.addWorksheet('Shots',{views:[{state:'frozen',ySplit:1}]})
 const columns=[...new Set(shots.flatMap(s=>Object.keys(s)))].filter(k=>k!=='user_id')
 sheet.columns=columns.map(key=>({header:key,key,width:['prompt','desc','action','notes'].includes(key)?55:18}))
 for(const shot of shots)sheet.addRow(Object.fromEntries(columns.map(k=>[k,shot[k]===null?'':typeof shot[k]==='object'?JSON.stringify(shot[k]):shot[k]])))
 sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF263748'}}
 sheet.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,shots.length+1),column:Math.max(1,columns.length)}}
 sheet.eachRow(row=>{row.alignment={vertical:'top',wrapText:true}})
 return new Uint8Array(await workbook.xlsx.writeBuffer())
}
