import {parseAmount} from './split.js'

export function parseReceipt(text){
  const items=[]
  let amount=0, best=0
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim().replace(/\s+/g,' ')
    const match=line.match(/(?:^|\s|₹|Rs\.?|INR)(\d[\d,]*(?:\.\d{1,2})?)(?:\s*(?:INR|Rs\.?|\/-))?$/i)
    if(!match) continue
    const cost=parseAmount(match[1].replaceAll(',',''))
    const title=line.slice(0,match.index).replace(/(?:₹|Rs\.?|INR|[:=.-])\s*$/i,'').trim()
    if(!cost||!/[a-z]/i.test(title))continue
    if(/\b(?:sub\s*total|total\s*(?:qty|quantity|items|tax|discount|savings))\b/i.test(title))continue
    const rank=/\b(?:grand total|net payable|amount payable|total payable|amount due|final amount|net amount|bill total)\b/i.test(title)?3:
      /\btotal\b/i.test(title)?2:/^(?:amount|payable|net|to pay|balance due)$/i.test(title)?1:0
    if(rank){
      if(rank>=best){best=rank;amount=cost}
      continue
    }
    if(/\b(?:cgst|sgst|igst|gst|tax|vat|cash|change|card|upi|paid|round\s*off|discount|savings|service charge|invoice|phone|tel|date|table|order|bill no|receipt|mobile|gstin|qty|balance)\b/i.test(title))continue
    items.push(title+' — ₹'+(cost/100).toFixed(2))
  }
  return {amount,items}
}

export async function scanReceipt(file,progress){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024) throw Error('Image size or format')
  progress('Preparing image on this device…')
  const bitmap=await createImageBitmap(file)
  const scale=Math.min(2,2500/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(bitmap.width*scale)
  canvas.height=Math.round(bitmap.height*scale)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  progress('Loading the receipt scanner…')
  const {default:OCR}=await import('/ocr/tesseract.esm.min.js')
  let worker,timeout,expired=false
  const run=async()=>{
    worker=await OCR.createWorker('eng',1,{
      workerBlobURL:false,workerPath:location.origin+'/ocr/worker.min.js',
      corePath:location.origin+'/ocr/tesseract-core-lstm.wasm.js',langPath:location.origin+'/ocr',
      logger:m=>{if(!expired&&m.status==='recognizing text')progress('Reading receipt… '+Math.round(m.progress*100)+'%')},
      errorHandler:()=>{}
    })
    if(expired){await worker.terminate();return}
    await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'})
    const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    const result=await worker.recognize(image)
    return parseReceipt(result.data.text)
  }
  try{
    return await Promise.race([run(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Scanner timed out')),90000)})])
  }finally{expired=true;clearTimeout(timeout);await worker?.terminate()}
}
