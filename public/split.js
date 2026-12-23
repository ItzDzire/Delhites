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
