import {test} from 'node:test'
import assert from 'node:assert/strict'
import {equal, weighted, validRatio, sum, maxParts} from '../public/split.js'
import {report, csv} from '../public/reports.js'
import {names} from '../public/names.js'

test('ratio keeps exact totals for all 31 member selections and extreme bill values',()=>{
  for(let mask=1;mask<32;mask++){
    const members=names.map((_,i)=>Boolean(mask & (1<<i)))
    const parts=members.map((m,i)=>m?[100,1,3,45,8][i]:0)
    for(const total of [1,2,23,197,10001,9999999999,1e10]){
      const amounts=weighted(total,parts)
      assert.equal(sum(amounts),total)
      assert.deepEqual(weighted(total,members.map(m=>m?5:0)),equal(total,members))
      amounts.forEach((amount,i)=>{
        assert(Number.isSafeInteger(amount))
        if(!members[i]) assert.equal(amount,0)
        assert(Math.abs(amount-total*parts[i]/sum(parts))<1)
      })
    }
  }
  assert.deepEqual(weighted(2,[1,0,2,0,3]),[0,0,1,0,1])
  assert.deepEqual(weighted(1,[0,1,1,1,0]),[0,1,0,0,0])
})

test('unequal amounts are validated against selected members and positive parts',()=>{
  const bill={paid:[0,0,0,60000,0],parts:[1,2,0,0,3],selected:[true,true,false,false,true],share:[10000,20000,0,0,30000]}
  assert(validRatio(bill))
  for(const parts of [null,[],[0,0,0,0,0],[1,2,0,1,3],[1,2,0,0,0],[1.5,3,0,0,4.5],
    [1,-2,0,0,3],['1',2,0,0,3],[1,2,0,0,maxParts+1],[2,2,0,0,2]])
    assert(!validRatio({...bill,parts}))
  assert(!validRatio({...bill,selected:undefined}))
  assert(!validRatio({...bill,share:[9999,20001,0,0,30000]}))
})

test('reports and CSV preserve a ratio paid by someone outside the split',()=>{
  const bill={date:'2026-12-23',title:'Lunch',paid:[0,0,0,60000,0],parts:[1,2,0,0,3],
    selected:[true,true,false,false,true],share:[10000,20000,0,0,30000]}
  const data=report({names,items:[bill]},'2026-12')
  assert.deepEqual(data.net,[-10000,-20000,0,60000,-30000])
  assert.deepEqual(data.payments.map(p=>p.to),[3,3,3])
  assert.equal(sum(data.payments.map(p=>p.amount)),60000)
  assert.match(csv(names,'2026-12',data),/Anthea × 1 · Bhargav × 2 · Dhir × 3/)
})
