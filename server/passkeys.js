"use strict";
import { pool, first, transaction } from "./db.js";
import { siteOrigin, secureAttribute } from "./config.js";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from "@simplewebauthn/server";
import {
  allowed,
  json,
  loginRequired,
  member,
  passwordHash,
  random,
  same,
  signIn,
  validPost,
  waitMessage
} from "./access.js";
import { names } from "../public/names.js";
const invalid = () => json(
  { error: "Passkey verification failed. Try again or use your password." },
  400
);
const lifetime = 18e4;
const encode = (bytes) => btoa(String.fromCharCode(...bytes));
const decode = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
async function list(slot) {
  const { rows: results } = await pool.query("SELECT id,created FROM passkeys WHERE slot=$1 ORDER BY created DESC", [slot]);
  return results.map(row => ({...row,created:Number(row.created)}));
}
export async function GET(request) {
  const slot = await member(request);
  return slot === null ? loginRequired() : json({ keys: await list(slot) });
}
export async function POST(request) {
  if (!validPost(request)) return invalid();
  const origin = request.headers.get("Origin");
  if (origin !== siteOrigin)
    return invalid();
  const rpID = new URL(origin).hostname;
  const body = await request.json().catch(() => null);
  if (!body || !Number.isInteger(body.slot) || !names[body.slot])
    return invalid();
  const { action, slot } = body;
  const register = action === "add" || action === "save";
  const begin = action === "add" || action === "begin";
  if (!["add", "begin", "save", "login", "remove"].includes(action))
    return invalid();
  if ((register || action === "remove") && await member(request) !== slot)
    return loginRequired();
  const profile = await first("SELECT salt,verifier FROM profiles WHERE slot=$1", [slot]);
  if (!profile) return invalid();
  if (action === "add" || action === "remove") {
    if (!await allowed("member-" + slot)) return waitMessage();
    if (!body.password || typeof body.password !== "string" || body.password.length > 128 || !await same(
      await passwordHash(body.password, profile.salt),
      profile.verifier
    ))
      return json({ error: "Enter your current Delhites password." }, 403);
    await pool.query("DELETE FROM attempts WHERE bucket=$1", ["member-" + slot]);
    if (action === "remove") {
      if (typeof body.id !== "string") return invalid();
      await pool.query("DELETE FROM passkeys WHERE slot=$1 AND id=$2", [slot, body.id]);
      return json({ keys: await list(slot) });
    }
  }
  const userID = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("delhites-member:" + profile.salt)
    )
  );
  const purpose = register ? "register" : "authenticate";
  if (begin) {
    if (!await allowed("passkey-" + slot)) return waitMessage();
    const keys = await list(slot);
    if (!register && !keys.length)
      return json(
        { error: "No passkey saved. Sign in with your password." },
        400
      );
    const credentials = keys.map(({ id: id3 }) => ({ id: id3 }));
    const options = register ? await generateRegistrationOptions({
      rpName: "Delhites",
      rpID,
      userName: names[slot],
      userDisplayName: names[slot],
      userID,
      timeout: 12e4,
      attestationType: "none",
      excludeCredentials: credentials,
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        residentKey: "required",
        userVerification: "required"
      },
      supportedAlgorithmIDs: [-7, -257]
    }) : await generateAuthenticationOptions({
      rpID,
      userVerification: "required",
      allowCredentials: credentials,
      timeout: 12e4
    });
    const id2 = random();
    await transaction(async client => {
      await client.query("DELETE FROM ceremonies WHERE expires<=$1", [Date.now()]);
      await client.query("INSERT INTO ceremonies (id,slot,purpose,challenge,expires) VALUES($1,$2,$3,$4,$5)", [id2, slot, purpose, options.challenge, Date.now() + lifetime]);
  });
    return json(
      { options },
      200,
      "delhites_ceremony=" + id2 + "; HttpOnly" + secureAttribute + "; SameSite=Strict; Path=/api/passkeys; Max-Age=180"
    );
  }
  const id = request.headers.get("Cookie")?.match(/(?:^|;\s*)delhites_ceremony=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!id || typeof body.response?.id !== "string") return invalid();
  const pending = await first("DELETE FROM ceremonies WHERE id=$1 AND slot=$2 AND purpose=$3 AND expires>$4 RETURNING challenge", [id, slot, purpose, Date.now()]);
  if (!pending)
    return json({ error: "This request expired. Please try again." }, 400);
  const checks = {
    expectedOrigin: origin,
    expectedRPID: rpID,
    expectedChallenge: pending.challenge,
    requireUserVerification: true
  };
  if (register) {
    const result2 = await verifyRegistrationResponse({
      ...checks,
      response: body.response,
      supportedAlgorithmIDs: [-7, -257]
    }).catch(() => null);
    if (!result2?.verified || !result2.registrationInfo) return invalid();
    const credential = result2.registrationInfo.credential;
    const inserted = await pool.query("INSERT INTO passkeys(id,slot,public_key,counter,created) SELECT $1,slot,$3,$4,$5 FROM profiles WHERE slot=$2 AND salt=$6 FOR SHARE ON CONFLICT DO NOTHING", [credential.id,
      slot,
      encode(credential.publicKey),
      credential.counter,
      Date.now(),profile.salt
    ]);
    if (!inserted.rowCount)
      return json({ error: "That passkey is already registered." }, 409);
    return json({ keys: await list(slot) });
  }
  const response = body.response;
  const key = await first("SELECT id,public_key,counter FROM passkeys WHERE id=$1 AND slot=$2", [response.id, slot]);
  if (!key) return invalid();
  if (response.response?.userHandle && response.response.userHandle !== encode(userID).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, ""))
    return invalid();
  const result = await verifyAuthenticationResponse({
    ...checks,
    response,
    credential: {
      id: key.id,
      counter: Number(key.counter),
      publicKey: decode(key.public_key)
    }
  }).catch(() => null);
  if (!result?.verified) return invalid();
  const updated = await pool.query("UPDATE passkeys SET counter=$1 WHERE id=$2 AND slot=$3 AND counter=$4", [result.authenticationInfo.newCounter, key.id, slot, key.counter]);
  if (!updated.rowCount) return invalid();
  await pool.query("DELETE FROM attempts WHERE bucket=$1", ["passkey-" + slot]);
  return signIn(request, slot, profile.salt);
}
