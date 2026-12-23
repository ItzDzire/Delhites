import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {today,validDate,csv,report} from '../public/reports.js'
import {names} from '../public/names.js'
import {equal} from '../public/split.js'

test('calendar uses India time and rejects invalid dates',()=>{
  assert.equal(today(new Date('2026-12-31T18:30:00Z')),'2027-01-01')
  assert.equal(today(new Date('2026-12-31T18:29:59Z')),'2026-12-31')
  assert(validDate('2024-02-29'))
  for(const d of ['2026-02-29','2024-13-01','--',null,1]) assert(!validDate(d))
})
test('month totals, extra paise, transfers, undated entries and spreadsheet escaping',()=>{
  const base={title:'=sum(2,3)',paid:[0,0,0,0,10001],share:equal(10001,[true,true,false,false,true])}
  const group={names,items:[base,{...base,date:'2026-12-31'},{...base,date:'2027-01-01'}]}
  const data=report(group,'2026-12')
  assert.equal(data.total,10001)
  assert.equal(report(group).total,30003)
  assert.equal(report(group,'undated').total,10001)
  assert.equal(report(group,'2026-11').total,0)
  assert.deepEqual(data.payments,[{from:0,to:4,amount:3334},{from:1,to:4,amount:3334}])
  assert.match(csv(names,'2026-12',data),/"'=sum\(2,3\)"/)
})
test('install manifest provides real PNG sizes and versioned offline worker',()=>{
  const assets=JSON.parse(readFileSync('work/assets.json'))
  const manifest=JSON.parse(assets['manifest.webmanifest'].data)
  assert.equal(manifest.display,'standalone')
  assert.equal(manifest.start_url,'/')
  for(const i of manifest.icons){
    const png=Buffer.from(assets[i.src.slice(1)].data,'base64')
    assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),i.sizes)
  }
  assert.match(assets['sw.js'].data,/delhites-shell-[a-f0-9]{16}/)
})
