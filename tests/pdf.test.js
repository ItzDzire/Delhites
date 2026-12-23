import {test} from 'node:test'
import assert from 'node:assert/strict'
import pdfMake from 'pdfmake/build/pdfmake.js'
import fonts from 'pdfmake/build/vfs_fonts.js'
import {pdfDefinition} from '../public/pdf.js'
import {report} from '../public/reports.js'
import {names} from '../public/names.js'

test('multi-page monthly PDF preserves exact shares, repayments and period selection',async()=>{
  const bill={title:'Metro',category:'Metro',date:'2026-12-10',exact:true,selected:[true,true,false,false,false],paid:[60000,0,0,0,0],share:[12525,47475,0,0,0]}
  const group={names,items:[...Array.from({length:50},(_,i)=>({...bill,title:'Metro trip '+(i+1)})),{...bill,date:'2026-11-30',title:'Excluded'}],
    repayments:[{from:1,to:0,amount:15000,date:'2026-12-12'}]}
  const def=pdfDefinition(names,'2026-12',report(group,'2026-12'),1)
  const body=JSON.stringify(def.content)
  for(const text of ['₹125.25','₹474.75','₹150.00','Exact amounts','Metro trip 50'])assert(body.includes(text))
  assert(!body.includes('Excluded'))
  pdfMake.addVirtualFileSystem(fonts)
  const bytes=await new Promise(resolve=>pdfMake.createPdf(def).getBuffer(resolve))
  assert.equal(bytes.slice(0,5).toString(),'%PDF-')
  assert(bytes.toString('latin1').match(/\/Type \/Page\b/g).length>1)
})
