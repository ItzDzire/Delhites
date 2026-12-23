import {first} from './db.js'
import {member, loginRequired, validPost} from './access.js'

const reply = data => Response.json(data,{headers:{'Cache-Control':'no-store'}})

export async function GET(request){
  const slot=await member(request)
  if(slot===null) return loginRequired()
  const row=await first('SELECT preferences FROM profiles WHERE slot=$1',[slot])
  return row ? reply(row.preferences) : loginRequired()
}

export async function POST(request){
  if(!validPost(request)) return new Response(null,{status:403})
  const slot=await member(request)
  if(slot===null) return loginRequired()
  const {nickname,icon,budget}=await request.json().catch(()=>null)||{}
  if(typeof nickname!=='string'||nickname.length>24||/[\x00-\x1f]/.test(nickname)||
     !Number.isInteger(icon)||icon<0||icon>6||
     !Number.isSafeInteger(budget)||budget<0||budget>1e10)
    return Response.json({error:'Check your nickname, avatar and budget.'},{status:400})
  const row=await first('UPDATE profiles SET preferences=$1 WHERE slot=$2 RETURNING preferences',
    [{nickname:nickname.trim(),icon,budget},slot])
  return row ? reply(row.preferences) : loginRequired()
}
