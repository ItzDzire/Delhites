import {sum, settle, ratioLabel, isEven} from './split.js'

export function today(now=new Date()) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)
}
export function validDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value+'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value
}
export const labelDate = date => validDate(date) ?
  new Date(date+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}) : 'Undated'
export const periodOf = item => validDate(item.date) ? item.date.slice(0,7) : 'undated'
export const labelMonth = value => value === 'undated' ? 'Undated expenses' :
  new Date(value+'-01T00:00:00Z').toLocaleDateString('en-IN',{month:'long',year:'numeric',timeZone:'UTC'})

export const categories=['Food','Metro','Cab','Shopping','Entertainment','Groceries','Travel','Bills','Other']
export function report(group, period) {
  const items = period ? group.items.filter(b=>periodOf(b)===period) : group.items
  const totals = key => group.names.map((_,i)=>sum(items.map(b=>b[key][i])))
  const paid = totals('paid'), share = totals('share'), net = paid.map((n,i)=>n-share[i])
  const repayments=(group.repayments||[]).filter(p=>!period||periodOf(p)===period)
  for(const p of repayments){
    net[p.from]+=p.amount
    net[p.to]-=p.amount
  }
  return {items,paid,share,net,repayments,total:sum(paid),payments:settle(net)}
}

export function csv(names, period, data) {
  const rupees = n => (n/100).toFixed(2)
  const rows = [['Delhites',labelMonth(period),'INR'],['Total',rupees(data.total)],[],
    ['Person','Paid','Share','Balance'],
    ...names.map((name,i)=>[name,...[data.paid[i],data.share[i],data.net[i]].map(rupees)]),
    [],['Repaid on','From','To','Repaid'],
    ...data.repayments.map(p=>[p.date,names[p.from],names[p.to],rupees(p.amount)]),
    [],['From','To','Net for period only'],
    ...data.payments.map(p=>[names[p.from],names[p.to],rupees(p.amount)]),
    [],['Date','Expense','Payer','Amount',...names.map(name=>'Share · '+name),'Split method','Ratio parts','Category','Receipt items'],
    ...data.items.map(b=>[b.date||'Undated',b.title,names[b.paid.findIndex(Boolean)],rupees(sum(b.paid)),...b.share.map(rupees),
      b.exact?'Exact amounts':b.parts?'Ratio':isEven(b)?'Equal':'Custom',ratioLabel(b,names),b.category||'Other',b.receipt||''])]
  // Quote every cell and neutralise spreadsheet formulas in user-supplied text.
  return '\ufeff'+rows.map(row=>row.map(value=>{
    const text = /^[\s\u0000-\u001f]*[=+@-]/.test(value) && !/^-\d+\.\d\d$/.test(value) ? "'"+value : value
    return '"'+text.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')+'\r\n'
}

export function personalReport(group,slot,period){
  const {items,paid,share,net}=report(group,period)
  const expenses=items.filter(b=>b.share[slot]>0).sort((a,b)=>(b.date||'').localeCompare(a.date||''))
  const breakdown=categories.map(category=>({
    category,
    amount:sum(expenses.filter(b=>(b.category||'Other')===category).map(b=>b.share[slot]))
  })).filter(row=>row.amount).sort((a,b)=>b.amount-a.amount)
  return {expenses,breakdown,spent:share[slot],paid:paid[slot],balance:net[slot]}
}
