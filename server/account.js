"use strict";
import { makeCode } from "./recovery.js";
import { pool, first } from "./db.js";
import { names } from "../public/names.js";
import {
  allowed,
  json,
  member,
  passwordHash,
  random,
  same,
  signIn,
  signOut,
  validPost,
  waitMessage
} from "./access.js";
export async function GET(request) {
  const slot = await member(request);
  if (slot !== null) {
    const profile = await first('SELECT recovery_digest IS NOT NULL AS ready FROM profiles WHERE slot=$1',[slot])
    return json({slot,recoveryReady:profile.ready})
  }
  const { rows: results } = await pool.query("SELECT slot FROM profiles");
  const keys = await pool.query("SELECT DISTINCT slot FROM passkeys");
  return json({
    slot: null,
    needsCode: Boolean(process.env.GROUP_CODE),
    registered: results.map((row) => row.slot),
    withKeys: keys.rows.map((row) => row.slot)
  });
}
export async function POST(request) {
  if (!validPost(request)) return json({ error: "Invalid request." }, 403);
  const body = await request.json().catch(() => null);
  if (body?.action === "logout") return signOut(request);
  const { slot, action, password } = body || {};
  if (typeof slot !== "number" || !Number.isInteger(slot) || !names[slot] || typeof password !== "string" || !password || password.length > 128 || !["register", "login"].includes(action))
    return json({ error: "Select a name and enter a password." }, 400);
  if (!await allowed("member-" + slot)) return waitMessage();
  let salt, recoveryCode;
  if (action === "register") {
    if (process.env.GROUP_CODE && (typeof body.code !== "string" || body.code.length > 128 || !await same(body.code, process.env.GROUP_CODE)))
      return json({ error: "Enter the group setup code." }, 403);
    if (password.trim().length < 8)
      return json({ error: "Use at least 8 characters." }, 400);
    salt = random();
    const next = makeCode();
    recoveryCode = next.code;
    const result = await pool.query("INSERT INTO profiles(slot,salt,verifier,recovery_digest) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING", [slot, salt, await passwordHash(password, salt),next.hash]);
    if (!result.rowCount)
      return json(
        { error: "This name already has a password. Sign in instead." },
        409
      );
  } else {
    const account = await first("SELECT salt,verifier FROM profiles WHERE slot=$1", [slot]);
    if (!account || !await same(
      await passwordHash(password, account.salt),
      account.verifier
    ))
      return json({ error: "Incorrect password. Try again." }, 401);
    salt = account.salt;
  }
  return signIn(request, slot, salt, recoveryCode);
}
