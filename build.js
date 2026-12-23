// Build only from the tracked application files. No environment or database
// values are read here. Only the assets map is served as static content.
import {readFileSync as read, writeFileSync as write, mkdirSync, readdirSync} from 'node:fs'
import {zipSync} from 'fflate'

const files={}, zip={}, assets={}
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webp:'image/webp'}
const paths=['public/index.html','public/style.css','public/app.js','public/split.js','public/names.js','public/favicon.svg',
  'public/delhites.webp','public/skyline.webp','public/portraits.webp',
  'worker/index.js','build.js','package.json','package-lock.json','README.md','render.yaml','.env.example','.gitignore',
  ...['server','tests','drizzle'].flatMap(dir=>readdirSync(dir).filter(p=>p.endsWith(dir==='drizzle'?'.sql':'.js')).map(p=>dir+'/'+p))]
for(const path of paths){
  const bytes=read(path)
  zip[path]=bytes
  if(!path.endsWith('.webp') && path!=='package-lock.json') files[path]=bytes.toString()
  if(path.startsWith('public/')) assets[path.slice(7)]={type:types[path.split('.').pop()],data:bytes.toString(path.endsWith('.webp')?'base64':'utf8')}
}
assets['passkeys.js']={type:types.js,data:read('node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js','utf8')}
mkdirSync('work',{recursive:true})
write('work/assets.json',JSON.stringify(assets))
write('work/bundle.json',JSON.stringify({files,zip:Buffer.from(zipSync(zip)).toString('base64')}))
console.log('Built Delhites public assets and private source bundle.')
