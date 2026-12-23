import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {unzipSync} from 'fflate'
import {names} from '../public/names.js'
import {equal,sum,settle} from '../public/split.js'

test('every nonempty selection splits exactly in paise',()=>{
  for(let i=1;i<32;i++) {
    const selected=names.map((_,j)=>!!(i & (1<<j)))
    const parts=equal(10001,selected)
    assert.equal(sum(parts),10001)
    parts.forEach((value,j)=>assert.equal(!!value,selected[j]))
  }
  assert.deepEqual(settle([-400,0,-400,0,800]).map(p=>p.amount),[400,400])
})

test('build separates public assets from source',()=>{
  const assets=JSON.parse(readFileSync('work/assets.json'))
  assert(assets['portraits.webp'] && assets['passkeys.js'])
  assert(!Object.keys(assets).some(f=>f.startsWith('.') || f.includes('/') || f.includes('bundle')))
  const zip=unzipSync(Buffer.from(JSON.parse(readFileSync('work/bundle.json')).zip,'base64'))
  for(const p of ['server/index.js','worker/index.js','render.yaml','public/portraits.webp','drizzle/001_initial.sql'])
    assert.deepEqual(Buffer.from(zip[p]),readFileSync(p))
  assert(!zip['.env'])
})

test('production HTTP server with isolated Postgres schema', {skip: !process.env.TEST_DATABASE_URL, timeout:45000}, async t=>{
  const admin = new pg.Client({connectionString:process.env.TEST_DATABASE_URL})
  await admin.connect()
  const schema='test_'+randomUUID().replaceAll('-','')
  await admin.query('CREATE SCHEMA '+schema)
  const url=new URL(process.env.TEST_DATABASE_URL)
  url.searchParams.set('options','-c search_path='+schema)
  const check=new pg.Client({connectionString:url.href})
  await check.connect()
  const current=await check.query('SELECT current_schema() AS name')
  await check.end()
  assert.equal(current.rows[0].name, schema)
  const listener=createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  const port=listener.address().port
  listener.close()
  const origin='https://delhites-test.onrender.com'
  const code=randomUUID(), sourcePassword=randomUUID(), password=randomUUID()
  let server,cookie=''
  async function stop(){
    if(server && server.exitCode===null && server.signalCode===null){
      const ended=once(server,'exit')
      server.kill('SIGTERM')
      await ended
    }
  }
  t.after(async()=>{
    await stop()
    await admin.query('DROP SCHEMA '+schema+' CASCADE')
    await admin.end()
  })
  async function launch(){
    server=spawn(process.execPath,['server/index.js'],{
      env:{...process.env,PORT:String(port), NODE_ENV:'production',DATABASE_URL:url.href,
        APP_ORIGIN:'',RENDER_EXTERNAL_URL:origin,SOURCE_PASSWORD:sourcePassword,GROUP_CODE:code},
      stdio:['ignore','pipe','inherit']
    })
    await new Promise((resolve,reject)=>{
      server.stdout.on('data',data=>{if(data.toString().includes('listening')) resolve()})
      server.once('exit',()=>reject(Error('Startup failed')))
    })
  }
  async function call(path,body,status=200,clientOrigin=origin){
    const response=await fetch('http://127.0.0.1:'+port+'/'+path,{
      method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
      headers:{'X-Delhites':'1','Content-Type':'application/json',Cookie:cookie,Origin:clientOrigin}
    })
    assert.equal(response.status,status,path)
    const header=response.headers.get('set-cookie')
    if(header?.startsWith('delhites_session=')){
      assert.match(header,/HttpOnly; Secure/)
      cookie=header.split(';')[0]
    }
    const content=await response.text()
    return response.headers.get('content-type')?.includes('application/json')? JSON.parse(content):content
  }
  await launch()
  assert.equal(await call('healthz'),'ok')
  assert.match(await call(''),/Delhites/)
  await call('source')
  await call('work/bundle.json',null,404)
  await call('api/group',null,401)
  await call('api/source',{password:sourcePassword},401)
  assert.deepEqual((await call('api/account')).registered,[])
  const user={slot:4,action:'register',password,code}
  await call('api/account',user,403,'https://other.example')
  await call('api/account',{...user,code:'wrong'},403)
  const {recoveryCode}=await call('api/account',user)
  assert.equal(recoveryCode.length,35)
  assert(!(await call('api/account')).recoveryCode)
  assert.equal((await call('api/account')).slot,4)
  await call('api/account',user,409)
  const keys=await call('api/passkeys',{slot:4,action:'add',password})
  assert.equal(keys.options.rp.id,new URL(origin).hostname)
  const ratio={title:'Cab',date:'2026-12-23',paid:[0,0,0,60000,0],selected:[true,true,false,false,true],parts:[1,2,0,0,3],share:[10000,20000,0,0,30000]}
  for(const change of [{parts:[0,2,0,0,3]},{parts:[1,2,0,0,2]},{parts:null},{share:[10001,19999,0,0,30000]}])
    await call('api/group',{version:0,data:{names,items:[{...ratio,...change}]}},400)
  const exact={title:'Snacks',exact:true,paid:[0,0,0,9000,0],selected:[true,true,false,false,true],share:[1501,2499,0,0,5000]}
  for(const change of [{parts:[1,2,0,0,3]},{selected:undefined},{share:[1500,2499,0,0,5000]},{share:[1500,2499,1,0,5000]}])
    await call('api/group',{version:0,data:{names,items:[{...exact,...change}]}},400)
  const data={names,items:[{title:'Lunch',paid:[0,0,0,0,120000],share:[40000,40000,0,0,40000]},ratio,exact]}
  await call('api/group',{version:0,data:{...data,items:[{...data.items[0],date:'2026-02-30'}]}},400)
  await call('api/group',{version:0,data},204)
  await call('api/group',{version:0,data},409)
  const tooMuch={from:0,to:4,date:'2025-01-01',amount:9999999}
  await call('api/group',{version:1,data:{...data,repayments:[tooMuch]}},400)
  await call('api/group',{version:1,data:{...data,repayments:[{...tooMuch,amount:-5}]}},400)
  await call('api/group',{version:1,data:{...data,items:[{...ratio,category:'Invalid'}]}},400)
  await call('api/group',{version:1,data:{...data,items:[{...ratio,receipt:'a'.repeat(3001)}]}},400)
  await call('api/source',{password:'wrong'},403)
  const bundle=await call('api/source',{password:sourcePassword})
  assert(bundle.zip && !JSON.stringify(bundle).includes(sourcePassword))
  await stop()
  await launch()
  assert.deepEqual(await call('api/group'),{version:1,data})
  await call('api/group',{version:1,data:{names,items:[]}},204)
  await call('api/account',{action:'logout'})
  await call('api/group',null,401)
  await call('api/account',{slot:4,password:'wrong',action:'login'},401)
  await call('api/account',{slot:4,password,action:'login'})
  assert.equal((await call('api/group')).version,2)
  const count=await admin.query('SELECT count(*) FROM '+schema+'.delhites_migrations')
  assert.equal(count.rows[0].count,'4')
  const prefs={nickname:'D',icon:2,budget:12525}
  await call('api/profile',{...prefs,budget:-1},400)
  await call('api/profile',{...prefs,slot:1})
  assert.deepEqual(await call('api/profile'),prefs)
  // Status is visible only to signed-in members. Multiple sessions are independent.
  const original=cookie
  cookie=''
  await call('api/profile',null,401)
  await call('api/presence',{},401)
  await call('api/presence',null,401)
  await call('api/activity-events',null,401)
  assert(!JSON.stringify(await call('api/account')).includes('lastLogin'))
  const second={...user,slot:1,password:randomUUID()}
  await call('api/account',second)
  assert.deepEqual(await call('api/profile'),{})
  const firstDevice=cookie
  cookie=''
  await call('api/presence',{},403,'https://other.example')
  await call('api/account',{action:'login',slot:1,password:second.password})
  const secondDevice=cookie
  const roster=async()=> (await call('api/presence',{})).members
  const other=async()=> (await roster()).find(record=>record.slot===1)
  assert.equal((await roster()).length,2)
  assert.deepEqual(Object.keys(await other()).sort(),['lastLogin','online','remainingMs','slot'])
  const lastLogin=(await other()).lastLogin
  assert(Number.isFinite(Date.parse(lastLogin)))
  await call('api/account',{action:'logout'})
  cookie=original
  assert.equal((await other()).online,true)
  await admin.query("UPDATE "+schema+".sessions SET last_active_at=now()-interval '61 seconds' WHERE slot=1")
  assert.equal((await other()).online,false)
  const spoofed=await call('api/presence',{slot:1})
  assert.equal(spoofed.members.find(m=>m.slot===1).online,false)
  cookie=secondDevice
  await call('api/presence',{},401)
  cookie=firstDevice
  const resumed=await other()
  assert(resumed.online && resumed.remainingMs>0 && resumed.remainingMs<=60000)
  assert.equal(resumed.lastLogin,lastLogin)
  assert.match(lastLogin,/T\d\d:\d\d:\d\d\./)
  await call('api/account',{action:'logout'})
  cookie=original
  assert.deepEqual(await other(),{slot:1,online:false,lastLogin,remainingMs:0})
  const issue={action:'issue',slot:4,password}
  await call('api/recovery',{...issue,password:'wrong'},403)
  await call('api/recovery',{...issue,slot:0},401)
  const fresh=await call('api/recovery',issue)
  const reset={action:'reset',slot:4,code:fresh.code.toLowerCase(),password:randomUUID()}
  await call('api/recovery',{...reset,code:recoveryCode},403)
  await call('api/recovery',{...reset,code},403)
  await call('api/recovery',reset,403,'https://invalid.example')
  await call('api/recovery',{...reset,password:'short'},400)
  await call('api/recovery',{...reset,slot:1},403)
  const oldCookie=cookie
  cookie=''
  await call('api/recovery',issue,401)
  await call('api/recovery',reset)
  await call('api/recovery',reset,403)
  cookie=oldCookie
  await call('api/group',null,401)
  await call('api/account',{slot:4,password,action:'login'},401)
  const login=await call('api/account',{slot:4,password:reset.password,action:'login'})
  assert.equal(login.recoveryReady,false)
  assert.equal((await call('api/group')).version,2)
  assert.equal((await admin.query('SELECT count(*) FROM '+schema+'.ceremonies')).rows[0].count,'0')
  const secure=await admin.query("SELECT relrowsecurity FROM pg_class WHERE oid=$1::regclass",[schema+'.profiles'])
  assert.equal(secure.rows[0].relrowsecurity,true)
})
