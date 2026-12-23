import {serveOCR} from './ocr.js'
import {subscribe,notify,closeStreams} from './events.js'
import {createServer} from 'node:http'
import {port,siteOrigin} from './config.js'
import {pool,migrate} from './db.js'
import router from '../worker/index.js'

const server = createServer(async (req,res) => {
  try {
    if(req.url.startsWith('/ocr/'))return await serveOCR(req,res)
    if (req.url === '/healthz' && ['GET','HEAD'].includes(req.method)) {
      await pool.query('SELECT 1 FROM ledger LIMIT 1')
      res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'})
      return res.end('ok')
    }
    if (!req.url.startsWith('/') || req.url.startsWith('//')) return res.writeHead(400).end()
    const body = []
    let size = 0
    if (req.method === 'POST') {
      const limit = req.url === '/api/group' ? 4*1024*1024 : 128*1024
      for await (const chunk of req) {
        size += chunk.length
        if (size > limit) return res.writeHead(413).end()
        body.push(chunk)
      }
    } else if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end()
    const request = new Request(siteOrigin + req.url, {
      method:req.method, headers:req.headers,
      body:body.length ? Buffer.concat(body) : undefined
    })
    if(req.method==='GET' && req.url==='/api/activity-events') return await subscribe(request,res)
    const response = await router.fetch(request)
    await notify(request,response)
    const headers = Object.fromEntries(response.headers)
    if (response.headers.has('set-cookie')) headers['set-cookie']=response.headers.getSetCookie()
    res.writeHead(response.status,headers)
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch (err) {
    console.error('Request failed',err.code || err.name)
    if (!res.headersSent) res.writeHead(503)
    res.end()
  }
})
server.requestTimeout=30000
try {
  await migrate()
  const host = new URL(process.env.DATABASE_URL).hostname
  console.log('Database migration complete. Endpoint type:', /(^|\.)supabase\.(com|co)$/.test(host) ? 'Supabase' : 'PostgreSQL')
  server.listen(port,'0.0.0.0',()=>console.log('Delhites listening on port',port))
} catch (err) {
  console.error('Database setup failed. Check DATABASE_URL and database permissions.',err.code || err.name)
  await pool.end()
  process.exitCode=1
}
function shutdown() {
  closeStreams()
  server.close(async()=>{await pool.end()})
  setTimeout(()=>process.exit(1),12000).unref()
}
process.once('SIGTERM',shutdown)
process.once('SIGINT',shutdown)
