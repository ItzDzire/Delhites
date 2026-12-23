import {labelMonth,labelDate} from './reports.js'
import {sum,members,isEven} from './split.js'

const ink='#101b33',jade='#006a52',muted='#47586a'
const money=n=>(n<0?'−':'')+'₹'+(Math.abs(n)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})
const clean=s=>s.replace(/[\x00-\x1f]/g,' ').replace(/\S{19,}/gu,w=>w.replace(/(.{16})(?=.)/gu,'$1\u200b'))
const right=n=>({text:money(n),alignment:'right',noWrap:true})
const heading=text=>({text,bold:true,fontSize:13,margin:[0,16,0,6],headlineLevel:1})
const layout={
  vLineWidth:()=>0,hLineWidth:()=>0,paddingTop:()=>6,paddingBottom:()=>6,
  paddingLeft:()=>7,paddingRight:()=>7,
  fillColor:i=>i===0?ink:i%2?'#f1f6f5':'#ffffff'
}
function table(widths,headers,rows){
  return {layout,table:{widths,headerRows:1,dontBreakRows:true,keepWithHeaderRows:1,
    body:[headers.map(h=>({text:h.replace(/^>/,''),alignment:h.startsWith('>')?'right':'left',color:'white',bold:true})),...rows]}}
}
export function pdfDefinition(people,period,data,slot){
  const names=people.map(clean),month=labelMonth(period)
  const {paid,share,net,total,items,repayments}=data
  const stats=[['GROUP SPEND',money(total)],['YOUR SHARE',money(share[slot])],['EXPENSES',String(items.length)]]
  const content=[
    {text:month,fontSize:25,bold:true,margin:[0,0,0,4]},
    {text:'Expense report for '+names[slot]+'   /   Indian rupees',color:muted,margin:[0,0,0,14]},
    {layout:'noBorders',table:{widths:['*','*',88],body:[stats.map(([key,value],i)=>({
      fillColor:i===2?'#ffdc72':'#c0eeeb',margin:[10,9,4,9],
      stack:[{text:key,fontSize:8,bold:true},{text:value,fontSize:15,bold:true,margin:[0,4,0,0]}]
    }))]}},
    heading('Member balances'),
    table(['*',106,106,106],['Member','>Paid','>Share','>Net'],names.map((name,i)=>[
      {text:name,bold:true},right(paid[i]),right(share[i]),{...right(net[i]),bold:true,color:net[i]<0?'#a23825':jade}
    ])),
    {text:'Net includes repayments in this period. Positive means credit and negative means debt. Check the dashboard for balances across all months.',color:muted,margin:[0,6,0,0]},
    heading('Repayments recorded'),
    repayments.length?table([74,'*','*',100],['Date','From','To','>Amount'],repayments.map(p=>[
      labelDate(p.date),names[p.from],names[p.to],right(p.amount)
    ])):{text:'No repayments in this period.',color:muted}
  ]
  if(items.length){
    content.push(heading('Expenses and individual shares'),table(['*',92],['Expense','>Bill total'],
      [...items].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).map(b=>{
        const method=b.exact?'Exact amounts':b.parts?'Ratio':isEven(b)?'Equal':'Custom'
        const shares=members(b).map((yes,i)=>yes?names[i]+(b.parts?' × '+b.parts[i]:'')+' '+money(b.share[i]):'').filter(Boolean)
        return [{stack:[
          {text:clean(b.title),fontSize:10,bold:true},
          {text:[labelDate(b.date),b.category||'Other','Paid by '+names[b.paid.findIndex(Boolean)],method].join('   ·   '),color:muted,margin:[0,3,0,3]},
          {text:shares.join('   /   '),color:jade}
        ]},{...right(sum(b.paid)),bold:true}]
      })))
  }
  return {
    info:{title:'Delhites — '+month,author:'Delhites'},pageSize:'A4',pageMargins:[36,64,36,48],
    defaultStyle:{fontSize:9,color:ink,lineHeight:1.12},
    header:()=>({margin:[36,22,36,0],columns:[{text:'Delhites',bold:true,color:jade,fontSize:17},{text:month,alignment:'right',color:muted,margin:[0,6,0,0]}]}),
    footer:(page,count)=>({margin:[36,15,36,0],columns:[{text:'Delhites   /   Private group report',color:muted},{text:page+' / '+count,alignment:'right',color:muted}]}),
    pageBreakBefore:(node,following)=>node.headlineLevel===1&&!following.length,
    content
  }
}
let library
function loadScript(src){
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src=src
    script.onload=resolve
    script.onerror=reject
    document.head.append(script)
  })
}
export async function downloadPDF(people,period,data,slot){
  library??=loadScript('/pdfmake.min.js').then(()=>loadScript('/vfs_fonts.js')).catch(e=>{library=null;throw e})
  await library
  const pdf=window.pdfMake.createPdf(pdfDefinition(people,period,data,slot))
  await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('PDF timeout')),60000)
    pdf.getBlob(blob=>{
      clearTimeout(timeout)
      const link=document.createElement('a')
      link.href=URL.createObjectURL(blob)
      link.download='Delhites-'+period+'.pdf'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),60000)
      resolve()
    })
  })
}
