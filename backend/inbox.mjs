import {userForRequest} from './auth.mjs'
import {json,err,readJson,nowIso} from './util.mjs'
export async function isOperator(u,env){
 if(!u?.google_sub || !u.email || !env.VRT_SUPPORT_OWNER) return false
 const data=new TextEncoder().encode('vrt-owner-2:'+u.google_sub+':'+u.email.trim().toLowerCase())
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')===env.VRT_SUPPORT_OWNER
}
export async function inbox(req,env){
 const user=await userForRequest(req,env)
 if(!user)return err(401,'login_required')
 if(!await isOperator(user,env))return err(403,'forbidden')
 const db=env.DB
 if(req.method==='POST'){
  if(req.headers.get('origin')!==new URL(req.url).origin || !req.headers.get('content-type')?.startsWith('application/json')) return err(403,'invalid_origin')
  const {id,action}=await readJson(req)
  const updates={read:'seen_at=?',close:'closed_at=coalesce(closed_at,?),seen_at=coalesce(seen_at,?)',reopen:'closed_at=NULL',hold:'held=1',release:'held=0'}
  if(!Number.isSafeInteger(id)||id<1||typeof action!=='string'||!Object.hasOwn(updates,action))return err(400,'bad_action')
  const sql=updates[action],time=nowIso()
  const [,r]=await db.batch([
   db.prepare('INSERT OR IGNORE INTO vrt_ticket_state(message_id) SELECT id FROM shipsite_contact_messages WHERE id=?').bind(id),
   db.prepare('UPDATE vrt_ticket_state SET '+sql+' WHERE message_id=?').bind(...Array(sql.split('?').length-1).fill(time),id)
  ])
  return r.meta.changes?json({ok:true}):err(404,'not_found')
 }
 if(req.method!=='GET')return err(405,'method_not_allowed')
 const q=new URL(req.url).searchParams, after=Number(q.get('before')||Number.MAX_SAFE_INTEGER)
 if(!Number.isSafeInteger(after)||after<1)return err(400,'bad_cursor')
 const join=' FROM shipsite_contact_messages m LEFT JOIN vrt_ticket_state t ON m.id=t.message_id '
 const counts=await db.prepare('SELECT count(*) AS unread,max(m.id) AS newest'+join+'WHERE t.seen_at IS NULL').first()
 if(q.has('summary'))return json(counts)
 const {results}=await db.prepare('SELECT m.id,m.created_at,m.name,m.email,m.message,t.seen_at,t.held,t.closed_at'+join+'WHERE m.id<? AND t.closed_at IS '+(q.has('closed')?'NOT ':'')+'NULL ORDER BY m.id DESC LIMIT 21').bind(after).all()
 return json({...counts,items:results.slice(0,20),more:results.length>20})
}
export async function cleanup(db,now=Date.now()){
 const cutoff=new Date(now-90*86400000).toISOString()
 return db.batch([
  db.prepare("DELETE FROM shipsite_contact_messages WHERE id IN (SELECT message_id FROM vrt_ticket_state WHERE held=0 AND closed_at IS NOT NULL AND closed_at<? ORDER BY closed_at LIMIT 500)").bind(cutoff),
  db.prepare("DELETE FROM shipsite_events WHERE id IN (SELECT id FROM shipsite_events WHERE occurred_at<? AND name NOT IN ('trial_task','trial_limit_hit','purchase','refund','checkout_started','checkout_completed','checkout_error') ORDER BY occurred_at LIMIT 10000)").bind(cutoff)
 ])
}
