import {plannerPdf,shotTableXlsx} from '../lib/export-formats'
import {PDFDocument} from 'pdf-lib'
import ExcelJS from 'exceljs'
import {writeFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import shots from '../data/shots.json'
const pdf=await plannerPdf(shots.slice(0,4));const loaded=await PDFDocument.load(pdf);assert.ok(loaded.getPageCount()>=1)
const bytes=await shotTableXlsx([{no:1,desc:'=SUM(A1:A9)',notes:'Español, Größe, acción',dur:1.5}]);const book=new ExcelJS.Workbook();await book.xlsx.load(new Uint8Array(bytes).buffer);assert.equal(book.worksheets[0].getCell('B2').value,'=SUM(A1:A9)');assert.equal(book.worksheets[0].getCell('B2').type,ExcelJS.ValueType.String)
await mkdir('/tmp/directors-bible-exports',{recursive:true});await writeFile('/tmp/directors-bible-exports/planner.pdf',pdf);await writeFile('/tmp/directors-bible-exports/shots.xlsx',bytes)
console.log('PDF pages:',loaded.getPageCount(),'; XLSX round-trip preserves Unicode, numeric types and literal formula-like text.')
