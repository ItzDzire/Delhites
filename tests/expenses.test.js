import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseReceipt} from '../public/receipt.js'
import {report,csv} from '../public/reports.js'
import {names} from '../public/names.js'
test('scan distinguishes payable, items, tax and other totals',()=>{
  const receipt=parseReceipt('Veg Roll  200.00\nSoda Rs. 50\nSubtotal 250.00\nCGST 2.50\nGrand Total ₹ 252.50\nCash 300\nChange 47.50')
  assert.equal(receipt.amount,25250)
  assert.deepEqual(receipt.items,['Veg Roll — ₹200.00','Soda — ₹50.00'])
  assert.equal(parseReceipt('Grand Total INR 1,234.56').amount,123456)
  assert.equal(parseReceipt('Tea 100').amount,0)
})
test('repayments do not inflate spending or alter original shares',()=>{
 const bill={date:'2026-12-02',title:'Lunch',category:'Food',paid:[10000,0,0,0,0],share:[5000,5000,0,0,0]}
 const p={from:1,to:0,amount:2000,date:'2026-12-03'}
 const group={items:[bill],names,repayments:[p]}
 const data=report(group)
 assert.equal(data.total,10000)
 assert.equal(data.payments[0].amount,3000)
 assert.match(csv(names,'2026-12',data),/Food/)
 group.repayments.push({...p,amount:3000})
 assert.deepEqual(report(group).payments,[])
 assert.deepEqual(report(group).share,bill.share)
})
