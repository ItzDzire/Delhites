"use strict";
export const sum = (values) => values.reduce((a, b) => a + b, 0);
export const members = (bill) => bill.selected ?? bill.share.map((value) => value > 0);
export function parseAmount(value) {
  const input = value.trim();
  if (!/^(?:\d{1,9}(?:\.\d{0,2})?|\.\d{1,2})$/.test(input)) return 0;
  const [rupees, fraction = ""] = input.split(".");
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return paise <= 1e10 ? paise : 0;
}
export function resizeGroup(selected, count, payer) {
  const order = selected.map((_, i) => i).sort(
    (a, b) => Number(selected[b]) - Number(selected[a]) || Number(b === payer) - Number(a === payer) || a - b
  );
  const keep = order.slice(0, count);
  return selected.map((_, i) => keep.includes(i));
}
export function equal(total, selected) {
  const count = selected.filter(Boolean).length;
  if (!count) return selected.map(() => 0);
  let remainder = total % count;
  return selected.map(
    (included) => included ? Math.floor(total / count) + (remainder-- > 0 ? 1 : 0) : 0
  );
}
export function isEven(bill) {
  const amounts = equal(sum(bill.paid), members(bill));
  return bill.share.every((share, i) => share === amounts[i]);
}
export function settle(net) {
  const balances = net.slice();
  const payments = [];
  while (Math.max(...balances) > 0) {
    const from = balances.indexOf(Math.min(...balances));
    const to = balances.indexOf(Math.max(...balances));
    const amount = Math.min(-balances[from], balances[to]);
    if (amount <= 0) break;
    payments.push({ from, to, amount });
    balances[from] += amount;
    balances[to] -= amount;
  }
  return payments;
}

// One positive whole-number weight per included member. Keep the five
// stable profile slots even for tiny bills that round a share down to zero.
export const maxParts = 100
export function weighted(total, parts) {
  const units = sum(parts)
  if (!units) return parts.map(()=>0)
  // Largest remainder in integer paise. Even at the bill limit, total * 100
  // stays within the exact integer range of a JavaScript Number.
  const products = parts.map(weight=>total*weight)
  const shares = products.map(product=>Math.floor(product/units))
  const priority = products.map((product,i)=>({i,remainder:product%units}))
    .sort((a,b)=>b.remainder-a.remainder || a.i-b.i)
  const remaining = total-sum(shares)
  for (let j=0;j<remaining;j++) shares[priority[j].i]++
  return shares
}

export function validRatio(bill) {
  const {parts,selected,paid,share} = bill
  if (!Array.isArray(parts) || parts.length!==5 || !Array.isArray(selected) || selected.length!==5 ||
    !parts.every((w,i)=>Number.isInteger(w) && w>=0 && w<=maxParts && (w>0)===selected[i]) ||
    !parts.some(Boolean)) return false
  return weighted(sum(paid),parts).every((value,i)=>share[i]===value)
}

export function ratioLabel(bill,people) {
  if (!bill.parts) return ''
  return bill.parts.map((weight,i)=>weight ? people[i]+' × '+weight : '').filter(Boolean).join(' · ')
}

// Blank amounts require a decision. An explicit zero is valid.
export function exactAmounts(values,selected){
  const shares=values.map((raw,i)=>{
    if(!selected[i]) return 0
    const value=raw.trim()
    if(/^(?:0{1,9}(?:\.0{0,2})?|\.00?)$/.test(value))return 0
    return parseAmount(value)||null
  })
  return {shares,assigned:sum(shares),complete:!shares.includes(null)}
}
