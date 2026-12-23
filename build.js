// Build only from the tracked application files. No environment or database
// values are read here. Only the assets map is served as static content.
import {readFileSync as read, writeFileSync as write, mkdirSync, readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {zipSync} from 'fflate'

const files={}, zip={}, assets={}
const types={png:'image/png',webmanifest:'application/manifest+json',html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webp:'image/webp'}
const paths=['public/index.html','public/style.css','public/app.js','public/split.js','public/names.js','public/favicon.svg',
  'public/pdf.js','public/receipt.js','public/reports.js','public/install.js','public/sw.js','public/manifest.webmanifest',
  'public/icon-192.png','public/icon-512.png','public/icon-180.png','public/maskable-512.png',
  'public/delhites.webp','public/skyline.webp','public/portraits.webp',
  'worker/index.js','build.js','package.json','package-lock.json','README.md','render.yaml','.env.example','.gitignore',
  ...['server','tests','drizzle'].flatMap(dir=>readdirSync(dir).filter(p=>p.endsWith(dir==='drizzle'?'.sql':'.js')).map(p=>dir+'/'+p))]
for(const path of paths){
  const bytes=read(path)
  const binary=/\.(webp|png)$/.test(path)
  zip[path]=bytes
  if(!binary && path!=='package-lock.json') files[path]=bytes.toString()
  if(path.startsWith('public/')) assets[path.slice(7)]={type:types[path.split('.').pop()],data:bytes.toString(binary?'base64':'utf8')}
}
assets['passkeys.js']={type:types.js,data:read('node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js','utf8')}
for(const name of ['pdfmake.min.js','vfs_fonts.js']) assets[name]={type:types.js,data:read('node_modules/pdfmake/build/'+name,'utf8')}
const revision=createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0,16)
assets['sw.js'].data=assets['sw.js'].data.replace('__REVISION__',revision)
mkdirSync('work',{recursive:true})
write('work/assets.json',JSON.stringify(assets))
write('work/bundle.json',JSON.stringify({files,zip:Buffer.from(zipSync(zip)).toString('base64')}))
console.log('Built Delhites public assets and private source bundle.')
