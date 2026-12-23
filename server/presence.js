import {digest, json, loginRequired, validPost} from './access.js'
import {transaction} from './db.js'

// Only a live session can report its own activity. Never trust a client clock
// or a profile number supplied by the browser.
export async function POST(request) {
  if (!validPost(request)) return json({error:'Invalid request.'},403)
  const token=await digest(request)
  if (!token) return loginRequired()
  return transaction(async client=>{
    const active=await client.query(`
      UPDATE sessions SET last_active_at=now()
      WHERE digest=$1 AND expires>$2 RETURNING slot`,[token,Date.now()])
    if (!active.rowCount) return loginRequired()
    const result=await client.query(`
      SELECT p.slot, date_trunc('minute',p.last_login_at) AS "lastLogin",
        EXISTS (SELECT 1 FROM sessions s WHERE s.slot=p.slot
          AND s.expires>$1 AND s.last_active_at>now()-interval '60 seconds') AS online
      FROM profiles p ORDER BY p.slot`,[Date.now()])
    return json({slot:active.rows[0].slot,members:result.rows})
  })
}
