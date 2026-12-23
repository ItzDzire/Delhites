import test from 'node:test'
import assert from 'node:assert/strict'
import {personalReport} from '../public/reports.js'

test('personal shares exclude other months, payer advances and repayments',()=>{
  const bill={date:'2026-11-01',paid:[500,0],share:[125,375],category:'Food'}
  const group={names:['A','B'],items:[bill,{...bill,share:[0,500]},{...bill,date:'2026-12-01'}],
    repayments:[{date:bill.date,from:1,to:0,amount:200}]}
  assert.deepEqual(personalReport(group,0,'2026-11'),{expenses:[bill],breakdown:[{category:'Food',amount:125}],spent:125,paid:1000,balance:675})
  assert.equal(personalReport(group,1,'').spent,1250)
  assert.equal(personalReport(group,1,'2025-11').spent,0)
})
