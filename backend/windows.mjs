import { limits } from './limits.mjs';

export const DAY = 86400000;
export function tierOf(p){
  if(['pass','pass-30','practice-pass','range-program'].includes(p))return 'range-program';
  if(['pro','practice'].includes(p))return 'practice';
  if(['pro-annual','practice-annual'].includes(p))return 'practice-annual';
  return null;
}
// Always add months to the original UTC anchor, never to a clamped February date.
export function anniversary(start,n){
  const d=new Date(start),day=d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth()+n);
  const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(day,last));
  return d.getTime();
}
export const iso=t=>new Date(t).toISOString();
export function access(order,time){
  const tier=tierOf(order.product), course=tier==='range-program';
  const anchor=Date.parse(order.created_at);
  if(!tier||!['active','canceling'].includes(order.status)||!(anchor<=time))return null;
  // Previously granted open-ended legacy subscriptions have no period_end.
  const expires=order.period_end?Date.parse(order.period_end):
    !course&&['pro','pro-annual'].includes(order.product)?Infinity:NaN;
  if(!(expires>time))return null;
  let start=anchor,end=expires;
  if(!course){
    const d=new Date(time),b=new Date(anchor);
    let n=(d.getUTCFullYear()-b.getUTCFullYear())*12+d.getUTCMonth()-b.getUTCMonth();
    if(anniversary(anchor,n)>time)n--;
    start=anniversary(anchor,n);
    end=Math.min(expires,anniversary(anchor,n+1));
  }
  return {order_id:order.id,tier,course,starts:iso(start),ends:iso(end),
    period_end:Number.isFinite(expires)?iso(expires):null,
    renews:!course&&order.status==='active',limit:course?limits[tier].guided_sessions_per_course:limits[tier].guided_sessions_per_month,
    day:Math.min(course?30:Infinity,1+Math.floor((time-anchor)/DAY)),
    days_remaining:course?Math.ceil((end-time)/DAY):null};
}
export async function purchases(env,uid,now){
  const {results}=await env.DB.prepare("SELECT id,product,status,created_at,period_end FROM orders WHERE user_id=? AND status IN ('active','canceling') ORDER BY id DESC").bind(uid).all();
  const priority={'practice-annual':0,practice:1,'range-program':2};
  return results.map(o=>access(o,now)).filter(Boolean).sort((a,b)=>priority[a.tier]-priority[b.tier]);
}
