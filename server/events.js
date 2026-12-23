import {digest,member} from './access.js'

// Signals carry no profile or session data. Every roster read authenticates
// independently. This in-process fan-out targets a single Render instance.
const streams=new Map()
export async function subscribe(request,res){
  const site=request.headers.get('sec-fetch-site')
  if(site && site!=='same-origin') return res.writeHead(403).end()
  if(await member(request)===null) return res.writeHead(401).end()
  const key=await digest(request)
  if(res.destroyed) return
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'private, no-store, no-transform','X-Accel-Buffering':'no'})
  res.write('retry: 3000\ndata: ready\n\n')
  streams.set(res,key)
  const keep=setInterval(()=>res.write(': ping\n\n'),20000)
  const renew=setTimeout(()=>res.end(),300000)
  res.once('close',()=>{clearInterval(keep);clearTimeout(renew);streams.delete(res)})
}
export async function notify(request,response){
  if(!streams.size || request.method!=='POST' || !response.ok) return
  const path=new URL(request.url).pathname
  const beat=path==='/api/presence'
  if(!beat && !response.headers.get('set-cookie')?.startsWith('delhites_session=') && path!=='/api/recovery') return
  const sender=await digest(request)
  for(const [res,key] of streams){
    if(key!==sender && !res.destroyed && !res.writableNeedDrain) res.write('data: changed\n\n')
  }
}
export function closeStreams(){
  for(const res of streams.keys()) res.end()
}
