import {readFile} from 'node:fs/promises'

// Serve only pinned OCR resources, outside the generated source ZIP.
const paths=new Map([
  ['/ocr/tesseract.esm.min.js','tesseract.js/dist/tesseract.esm.min.js'],
  ['/ocr/worker.min.js','tesseract.js/dist/worker.min.js'],
  ['/ocr/tesseract-core-lstm.wasm.js','tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ['/ocr/eng.traineddata.gz','@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz']
])
export async function serveOCR(req,res){
  const path=paths.get(req.url)
  if(!path || !['GET','HEAD'].includes(req.method))return res.writeHead(404).end()
  const data=await readFile(new URL('../node_modules/'+path,import.meta.url))
  res.writeHead(200,{
    'Content-Type':path.endsWith('.js')?'text/javascript':'application/octet-stream',
    'Cache-Control':'public,max-age=86400','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' data:"
  })
  res.end(req.method==='HEAD'?undefined:data)
}
