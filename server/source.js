"use strict";
import { pool } from "./db.js";
import {
  allowed,
  json,
  loginRequired,
  member,
  same,
  validPost,
  waitMessage
} from "./access.js";
import bundle from "../work/bundle.json" with {type:"json"};
export async function POST(request) {
  if (!validPost(request)) return json({ error: "Invalid request." }, 403);
  const slot = await member(request);
  if (slot === null) return loginRequired();
  const secret = process.env.SOURCE_PASSWORD;
  if (!secret) return json({ error: "Source access is unavailable." }, 503);
  const body = await request.json().catch(() => null);
  if (!await allowed("source-" + slot)) return waitMessage();
  if (typeof body?.password !== "string" || body.password.length > 128 || !await same(body.password, secret))
    return json({ error: "Incorrect source password." }, 403);
  await pool.query("DELETE FROM attempts WHERE bucket=$1", ["source-" + slot]);
  return json(bundle);
}
