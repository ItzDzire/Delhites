import {digest, json, loginRequired, validPost} from './access.js'
import {transaction} from './db.js'

// A POST renews this session. Stream notifications request a read-only
// snapshot, so clients cannot trigger a cascade of new heartbeats.
export const GET=request=>snapshot(request,false)
export function POST(request){
  if(!validPost(request)) return json({error:'Invalid request.'},403)
  return snapshot(request,true)
}
async function snapshot(request,touch){
  const token=await digest(request)
  if(!token) return loginRequired()
  return transaction(async client=>{
    const active=await client.query(touch?
      'UPDATE sessions SET last_active_at=now() WHERE digest=$1 AND expires>$2 RETURNING slot':
      'SELECT slot FROM sessions WHERE digest=$1 AND expires>$2',[token,Date.now()])
    if(!active.rowCount) return loginRequired()
    const result=await client.query(`
      SELECT p.slot,p.last_login_at AS "lastLogin",
        COALESCE(ceil(max(least(s.expires,extract(epoch FROM s.last_active_at)*1000+60000))
          - extract(epoch FROM now())*1000),0)::integer AS "remainingMs"
      FROM profiles p LEFT JOIN sessions s ON s.slot=p.slot AND s.expires>$1
        AND s.last_active_at>now()-interval '60 seconds'
      GROUP BY p.slot ORDER BY p.slot`,[Date.now()])
    const members=result.rows.map(row=>({...row,online:row.remainingMs>0}))
    return json({slot:active.rows[0].slot,members})
  })
}
