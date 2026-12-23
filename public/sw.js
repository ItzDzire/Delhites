// The build replaces this identifier whenever any public resource changes.
const cacheName='delhites-shell-__REVISION__'
const shell=['/','/style.css','/app.js','/split.js','/names.js','/reports.js','/pdf.js','/receipt.js','/install.js',
  '/passkeys.js','/delhites.webp','/skyline.webp','/portraits.webp','/favicon.svg',
  '/manifest.webmanifest','/icon-192.png','/icon-512.png','/icon-180.png','/maskable-512.png']
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell.map(path=>new Request(path,{cache:'reload'})))))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys())
      if(name.startsWith('delhites-shell-') && name!==cacheName) await caches.delete(name)
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const r=event.request, url=new URL(r.url)
  if (r.method!=='GET' || url.origin!==self.location.origin || url.search || !shell.includes(url.pathname)) return
  event.respondWith(fetch(r).catch(async()=> (await caches.open(cacheName)).match(url.pathname)))
})
