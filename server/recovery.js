import {randomBytes, createHash} from 'node:crypto'
import {first, transaction} from './db.js'
import {names} from '../public/names.js'
import {allowed, json, loginRequired, member, passwordHash, random, same, validPost, waitMessage} from './access.js'

const digest = value => createHash('sha256').update(value).digest('hex')
const invalid = () => json({error:'Invalid or already used recovery code.'}, 403)
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function makeCode() {
  // 30 independent symbols, 150 random bits. Only the digest persists.
  const raw = Array.from(randomBytes(30), byte => alphabet[byte & 31]).join('')
  return {code:raw.match(/.{5}/g).join('-'), hash:digest(raw)}
}

export async function POST(request) {
  if (!validPost(request)) return json({error:'Invalid request.'},403)
  const {action,slot,password,code} = await request.json().catch(()=>null) || {}
  if (!Number.isInteger(slot) || !names[slot] || typeof password !== 'string' || !password || password.length > 128)
    return json({error:'Check your profile and password.'},400)

  if (action === 'issue') {
    if (await member(request) !== slot) return loginRequired()
    if (!await allowed('member-'+slot)) return waitMessage()
    const profile = await first('SELECT salt,verifier FROM profiles WHERE slot=$1',[slot])
    if (!profile || !await same(await passwordHash(password,profile.salt),profile.verifier))
      return json({error:'Enter your current Delhites password.'},403)
    const next = makeCode()
    const updated = await first('UPDATE profiles SET recovery_digest=$1 WHERE slot=$2 AND salt=$3 RETURNING slot',
      [next.hash,slot,profile.salt])
    if (!updated) return loginRequired()
    return json({code:next.code})
  }

  if (action !== 'reset') return json({error:'Invalid action.'},400)
  if (!await allowed('recovery-'+slot)) return waitMessage()
  if (password.trim().length < 8) return json({error:'Use at least 8 characters.'},400)
  if (typeof code !== 'string' || code.length > 80) return invalid()
  const normalized = code.toUpperCase().replace(/[\s-]/g,'')
  if (!/^[A-HJ-NP-Z2-9]{30}$/.test(normalized)) return invalid()
  const expected = digest(normalized)
  const row = await first('SELECT recovery_digest FROM profiles WHERE slot=$1',[slot])
  if (!row?.recovery_digest || !await same(expected,row.recovery_digest)) return invalid()
  const salt = random()
  const verifier = await passwordHash(password,salt)
  const changed = await transaction(async client => {
    // One concurrent redemption wins. Rotate salt and revoke device access together.
    const updated = await client.query(
      'UPDATE profiles SET salt=$1,verifier=$2,recovery_digest=NULL WHERE slot=$3 AND recovery_digest=$4',
      [salt,verifier,slot,expected])
    if (!updated.rowCount) return false
    await client.query('DELETE FROM sessions WHERE slot=$1',[slot])
    await client.query('DELETE FROM ceremonies WHERE slot=$1',[slot])
    await client.query('DELETE FROM passkeys WHERE slot=$1',[slot])
    await client.query('DELETE FROM attempts WHERE bucket IN ($1,$2,$3)',
      ['recovery-'+slot,'member-'+slot,'passkey-'+slot])
    return true
  })
  return changed ? json({reset:true}) : invalid()
}
