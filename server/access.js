"use strict";
import { pool, first, transaction } from "./db.js";
import { siteOrigin, secureAttribute } from "./config.js";
const encoder = new TextEncoder();
const lifetime = 60 * 60 * 24 * 7;
const cookieName = "delhites_session";
export function json(data, status = 200, cookie2) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    Vary: "Cookie"
  });
  if (cookie2) headers.set("Set-Cookie", cookie2);
  return Response.json(data, { status, headers });
}
export function validPost(request) {
  return request.headers.get("Origin") === siteOrigin && request.headers.get("content-type")?.split(";")[0] === "application/json" && request.headers.get("X-Delhites") === "1" && !["cross-site", "same-site"].includes(
    request.headers.get("Sec-Fetch-Site") || ""
  );
}
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (value) => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
export async function same(a, b) {
  const [left, right] = await Promise.all([hash(a), hash(b)]);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
export async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode(salt),
      iterations: 1e5,
      hash: "SHA-256"
    },
    key,
    256
  );
  return hex(new Uint8Array(derived));
}
function cookie(value) {
  return cookieName + "=" + value + "; HttpOnly" + secureAttribute + "; SameSite=Lax; Path=/; Max-Age=" + (value ? lifetime : 0);
}
export async function digest(request) {
  const token = request.headers.get("Cookie")?.split(";").map((s) => s.trim()).find((s) => s.startsWith(cookieName + "="))?.split("=")[1];
  return token && /^[a-f0-9]{64}$/.test(token) ? hex(await hash(token)) : "";
}
export async function member(request) {
  const token = await digest(request);
  if (!token) return null;
  const session = await first("SELECT slot FROM sessions WHERE digest=$1 AND expires>$2", [token, Date.now()]);
  return session?.slot ?? null;
}
export async function signOut(request) {
  await pool.query("DELETE FROM sessions WHERE digest=$1", [await digest(request)]);
  return json({ slot: null }, 200, cookie(""));
}
export async function signIn(request, slot, salt, recoveryCode) {
  const token = random(), now = Date.now();
  const profile = await transaction(async client => {
    const {rows} = await client.query("UPDATE profiles SET last_login_at=clock_timestamp() WHERE slot=$1 AND salt=$2 RETURNING recovery_digest IS NOT NULL AS ready",[slot,salt])
    if (!rows.length) return null
    await client.query("DELETE FROM sessions WHERE expires<=$1 OR digest=$2", [now, await digest(request)]);
    await client.query("INSERT INTO sessions (slot,digest,expires,last_active_at) VALUES($1,$2,$3,now())", [slot, hex(await hash(token)), now + lifetime * 1e3]);
    await client.query("DELETE FROM attempts WHERE bucket=$1", ["member-" + slot]);
    return rows[0];
  });
  if (!profile) return loginRequired();
  return json({ slot, recoveryReady:profile.ready, recoveryCode }, 200, cookie(token));
}
export async function allowed(bucket) {
  const now = Date.now();
  const row = await first(`INSERT INTO attempts(bucket,since,tries) VALUES($1,$2,1)
 ON CONFLICT(bucket) DO UPDATE SET
 tries=CASE WHEN attempts.since<$3 THEN 1 ELSE attempts.tries+1 END,
 since=CASE WHEN attempts.since<$4 THEN excluded.since ELSE attempts.since END RETURNING tries`, [bucket, now, now - 3e5, now - 3e5]);
  return !!row && row.tries <= 8;
}
export const waitMessage = () => json({ error: "Too many attempts. Try again in five minutes." }, 429);
export const loginRequired = () => json({ error: "Please sign in again." }, 401);
