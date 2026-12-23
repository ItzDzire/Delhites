"use strict";
import { pool, first } from "./db.js";
import { validDate, categories, report, today } from "../public/reports.js";
import { isEven, validRatio } from "../public/split.js";
import { names } from "../public/names.js";
import { member, loginRequired, validPost } from "./access.js";
export async function GET(request) {
  if (await member(request) === null) return loginRequired();
  const row = await first("SELECT version,data FROM ledger WHERE id=1");
  const data = row ? JSON.parse(String(row.data)) : null;
  if (row?.version === 1 && data.items.length === 0) data.names = names;
  return Response.json(row ? { version: row.version, data } : { version: 0 }, {
    headers: { "Cache-Control": "no-store" }
  });
}
const str = (s) => typeof s === "string" && s.trim() && s.length <= 50;
const valid = (a) => Array.isArray(a) && a.length === 5 && a.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e10);
const sum = (a) => a.reduce((x, y) => x + y, 0);
export async function POST(r) {
  if (!validPost(r)) return new Response(null, { status: 403 });
  if (await member(r) === null) return loginRequired();
  if (!r.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 400 });
  const { version: v, data: d, clearAll } = (await r.json().catch(() => null)) || {};
  if (!Number.isSafeInteger(v) || !Array.isArray(d?.names) || d.names.length !== 5 || !d.names.every(str) || !Array.isArray(d.items) || d.items.length > 5e3 || !d.items.every(
    (i) => str(i?.title) && (i.category===undefined || categories.includes(i.category)) &&
      (i.receipt===undefined || (typeof i.receipt==='string' && i.receipt.length<=3000)) && (i.date === undefined || validDate(i.date)) && valid(i.paid) && valid(i.share) && (i.selected === void 0 || Array.isArray(i.selected) && i.selected.length === 5 && i.selected.every(
      (v2, j) => typeof v2 === "boolean" && (v2 || i.share[j] === 0)
    )) && i.paid.filter((v2) => v2 > 0).length === 1 && sum(i.paid) === sum(i.share) && (i.exact === undefined
      ? i.parts === undefined || validRatio(i)
      : i.exact === true && i.parts === undefined && Array.isArray(i.selected))
  ))
    return new Response(null, { status: 400 });
  const legacy = d.items.filter((bill) => !bill.exact && bill.parts === undefined && !isEven(bill));
  if (d.repayments!==undefined && (!Array.isArray(d.repayments)||d.repayments.length>5000))
    return new Response(null,{status:400})
  if(v===0 && d.repayments?.length) return new Response(null,{status:400})
  if (v>0 || legacy.length) {
    const previous = await first("SELECT data FROM ledger WHERE id=1 AND version=$1", [v]);
    if (!previous) return new Response(null, { status: 409 });
    const prior=JSON.parse(previous.data)
    const before=prior.repayments||[], after=d.repayments||[]
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
    if(!same(before,after) && !(clearAll===true && !d.items.length && !after.length)){
      const p=after[0]
      const add=after.length===before.length+1 && same(after.slice(1),before)
        && p && Object.keys(p).length===4 && validDate(p.date) && p.date<=today()
        && Number.isSafeInteger(p.amount) && p.amount>0
        && report(prior).payments.some(x=>x.from===p.from && x.to===p.to && p.amount<=x.amount)
      const remove=after.length===before.length-1 && same(before.slice(1),after)
      if(!same(prior.items,d.items)||!same(prior.names,d.names)||!(add||remove))
        return Response.json({error:'Check the repayment and outstanding amount.'},{status:400})
    }
    const originals = new Map();
    for (const item of legacy.length ? prior.items : []) {
      const key = JSON.stringify(item);
      originals.set(key, (originals.get(key) ?? 0) + 1);
    }
    for (const item of legacy) {
      const key = JSON.stringify(item);
      const available = originals.get(key) ?? 0;
      if (!available) return new Response(null, { status: 400 });
      originals.set(key, available - 1);
    }
  }
  const result = await (v === 0 ? pool.query("INSERT INTO ledger(id,version,data) VALUES(1,1,$1) ON CONFLICT DO NOTHING", [JSON.stringify(d)]) : pool.query("UPDATE ledger SET data=$1,version=version+1 WHERE id=1 AND version=$2", [JSON.stringify(d), v]));
  return new Response(null, { status: result.rowCount ? 204 : 409 });
}
