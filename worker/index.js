import * as profile from '../server/profile.js'
import * as presence from '../server/presence.js'
import * as recovery from '../server/recovery.js'
import * as account from '../server/account.js'
import * as group from '../server/group.js'
import * as passkeys from '../server/passkeys.js'
import * as source from '../server/source.js'
import assets from '../work/assets.json' with { type: 'json' }

const routes = new Map(Object.entries({profile,account,group,passkeys,source,recovery,presence}))
export default {
  async fetch(request) {
    const path = new URL(request.url).pathname
    if (path.startsWith('/api/')) {
      const route = routes.get(path.slice(5))
      if (!route) return new Response(null,{status:404})
      if (!['GET','POST'].includes(request.method) || !route[request.method]) return new Response(null,{status:405})
      try { return await route[request.method](request) }
      catch (err) { console.error('API error',err.code || err.name); return Response.json({error:'Could not process this request.'},{status:500}) }
    }
    const file = ['/','/source','/source/'].includes(path) ? 'index.html' : path.slice(1)
    if (!Object.hasOwn(assets,file)) return new Response(null,{status:404})
    const {data,type} = assets[file]
    const payload = ['image/webp','image/png'].includes(type) ? Uint8Array.from(atob(data),c=>c.charCodeAt(0)) : data
    return new Response(request.method==='HEAD'?null:payload,{headers:{
      'Content-Type':type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"
    }})
  }
}
